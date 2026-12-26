import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrIntentRecord, SmartDiffResponse, type RunEvent } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { ReviewService } from './service.js';
import { IntentService } from './intent-service.js';
import { SmartDiffService } from './smart-diff-service.js';
import { RunResultService } from './run-result-service.js';
import { BriefService } from './brief-service.js';
import { LearnService } from './learn-service.js';
import { LearnFindingResponse, PrBriefStarted, PrBriefState, RunResultResponse, RunReviewBody, toLearnDto, toPrIntentDto, toRunResultDto, toSmartDiffDto } from './schemas.js';
import { getRunStatus } from './repository/run-status.repo.js';

/**
 * reviews module.
 *   POST   /pulls/:id/review  {agentId} | {all:true}  → run review(s); returns runs
 *   GET    /runs/:id/events                            → SSE stream of RunEvent (replay-first)
 *   GET    /runs/:id/trace                             → the single-document RunTrace
 *   GET    /runs/:id/result                            → run status + its review and findings (polled by the MCP server)
 *   GET    /pulls/:id/reviews                          → persisted reviews + findings for a PR
 *   GET    /pulls/:id/intent                           → the stored PR intent (PrIntentRecord) or null; never computes
 *   POST   /pulls/:id/intent                           → derive it now, bypassing the cache (409 no key, 502 failed)
 *   GET    /pulls/:id/brief                            → the stored PR brief and the state of its generation; no model, no GitHub
 *   POST   /pulls/:id/brief                            → 202 { status: 'generating' }; no body; 5 per minute
 *   GET    /pulls/:id/smart-diff                       → the PR's files grouped by role + finding lines; no model
 *   POST   /findings/:id/(accept|dismiss)              → finding actions
 *   POST   /findings/:id/learn                         → keep the finding as a learning (once); no model
 */
const FINDING_ACTIONS = ['accept', 'dismiss'] as const;
export default async function reviewsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new ReviewService(container);
  const intents = new IntentService(container, app.log);
  const briefs = new BriefService(container, intents, app.log);
  const smartDiffs = new SmartDiffService(container);
  const runResults = new RunResultService(container);
  const learner = new LearnService(container);

  // ---- Run a review (manual trigger) -------------------------------
  // Tight per-route limit: each call can fan out to expensive LLM runs.
  // Body is validated by the route schema (both fields optional; a missing body is `{}`).
  app.post(
    '/pulls/:id/review',
    {
      schema: { params: IdParams, body: RunReviewBody },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
    const { workspaceId } = await getContext(container, req);
    const body = req.body;
    const targets = await service.resolveTargets(workspaceId, {
      ...(body.agentId !== undefined ? { agentId: body.agentId } : {}),
      ...(body.all !== undefined ? { all: body.all } : {}),
    });
    const { runs, reviews } = await service.runReview(
      workspaceId,
      req.params.id,
      targets,
      req.log,
    );
    return { pr_id: req.params.id, runs, reviews };
  });

  // ---- SSE: live run events (replay buffer first, then live; ends on done) -
  // No rate limit: SSE is one long-lived connection, not burst traffic.
  app.get(
    '/runs/:id/events',
    { schema: { params: IdParams }, config: { rateLimit: false } },
    async (req, reply) => {
    await getContext(container, req);
    const runId = req.params.id;

    // The RunBus only knows runs of THIS process, and only until their
    // retention expires. For anything else the database decides: a row that is
    // still `running` belongs to a runner in this process that has not
    // published yet (rows orphaned by a dead process are reaped on boot), so
    // the stream waits for it. Every other case — finished run, reaped run, no
    // such row — has no live source left: replay the persisted trace log, if
    // there is one, and END the stream instead of waiting forever.
    let persisted: RunEvent[] | null = null;
    if (!container.runBus.isTracked(runId)) {
      const status = await getRunStatus(container.db, runId);
      if (status !== 'running') {
        const trace = await service.getRunTrace(runId);
        persisted = (trace?.log ?? []).map((line, i) => ({
          runId,
          seq: i + 1,
          kind: line.kind,
          msg: line.msg,
          t: line.t,
        }));
      }
    }

    reply.sse(
      (async function* () {
        if (persisted) {
          for (const e of persisted) yield { id: String(e.seq), event: e.kind, data: JSON.stringify(e) };
          return;
        }

        // Bridge the in-memory RunBus to an async iterator the SSE plugin drains.
        const queue: RunEvent[] = [];
        let resolve: (() => void) | null = null;
        let done = false;

        const unsubscribe = container.runBus.subscribe(runId, (e) => {
          queue.push(e);
          resolve?.();
        });
        const offDone = container.runBus.onDone(runId, () => {
          done = true;
          resolve?.();
        });

        try {
          while (true) {
            if (queue.length === 0) {
              if (done) break;
              await new Promise<void>((r) => (resolve = r));
              resolve = null;
              continue;
            }
            const e = queue.shift()!;
            yield {
              id: String(e.seq),
              event: e.kind,
              data: JSON.stringify(e),
            };
          }
        } finally {
          unsubscribe();
          offDone();
        }
      })(),
    );
  });

  // ---- Active (in-flight) runs for a PR (server source of truth) ----------
  app.get('/pulls/:id/runs/active', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.activeRuns(workspaceId, req.params.id);
  });

  // ---- All runs for a PR (any status; the run history, incl. failures) -----
  app.get('/pulls/:id/runs', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listRuns(workspaceId, req.params.id);
  });

  // ---- Delete one run from the history (+ its trace) ----------------------
  app.delete('/runs/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const ok = await service.deleteRun(workspaceId, req.params.id);
    return { ok };
  });

  // ---- Cancel an in-flight run --------------------------------------------
  app.post('/runs/:id/cancel', { schema: { params: IdParams } }, async (req) => {
    await getContext(container, req);
    await service.cancelRun(req.params.id);
    return { ok: true };
  });

  // ---- Run trace (single document; A5 enriches with multi-agent/stats) ----
  app.get('/runs/:id/trace', { schema: { params: IdParams } }, async (req) => {
    await getContext(container, req);
    const trace = await service.getRunTrace(req.params.id);
    if (!trace) throw new NotFoundError('Run trace not found');
    return trace;
  });

  // ---- Reads --------------------------------------------------------------
  app.get('/pulls/:id/reviews', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.reviewsForPull(workspaceId, req.params.id);
  });

  // ---- PR intent -----------------------------------------------------------
  // GET only reads what a review (or an earlier POST) stored: opening a PR page
  // never starts a model call. POST derives it now, past the cache; each call is
  // one model request, hence the tight per-route limit.
  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams, response: { 200: PrIntentRecord.nullable() } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const found = await intents.get(workspaceId, req.params.id);
      return found ? toPrIntentDto(found) : null;
    },
  );

  app.post(
    '/pulls/:id/intent',
    {
      schema: { params: IdParams, response: { 200: PrIntentRecord } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toPrIntentDto(await intents.recompute(workspaceId, req.params.id));
    },
  );

  // ---- PR brief ------------------------------------------------------------
  // GET only reads the stored brief and the state of a generation: never GitHub, never a model.
  // POST starts a generation in the background (202) and has no body; each generation is at most one
  // brief request (plus the Intent step), hence the tight per-route limit.
  app.get(
    '/pulls/:id/brief',
    { schema: { params: IdParams, response: { 200: PrBriefState } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return briefs.state(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/brief',
    {
      schema: { params: IdParams, response: { 202: PrBriefStarted } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      await briefs.start(workspaceId, req.params.id);
      return reply.code(202).send({ status: 'generating' as const });
    },
  );

  // ---- Smart Diff ----------------------------------------------------------
  // Deterministic grouping of the PR's files by role; reads only, never a model call.
  app.get(
    '/pulls/:id/smart-diff',
    { schema: { params: IdParams, response: { 200: SmartDiffResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toSmartDiffDto(await smartDiffs.get(workspaceId, req.params.id));
    },
  );

  // ---- Run result ------------------------------------------------------------
  // Status of one run with its review and findings; reads only.
  app.get(
    '/runs/:id/result',
    { schema: { params: IdParams, response: { 200: RunResultResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toRunResultDto(await runResults.get(workspaceId, req.params.id));
    },
  );

  // ---- Delete a whole review run (one agent's pass) + its findings --------
  app.delete('/reviews/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const ok = await service.deleteReview(workspaceId, req.params.id);
    if (!ok) throw new NotFoundError('Review not found');
    return { ok: true };
  });

  // ---- Finding actions (accept / dismiss) ---------------------------------
  for (const action of FINDING_ACTIONS) {
    app.post(`/findings/:id/${action}`, { schema: { params: IdParams } }, async (req) => {
      const { workspaceId } = await getContext(container, req);
      const result = await service.actOnFinding(workspaceId, req.params.id, action);
      return result;
    });
  }

  app.post(
    '/findings/:id/learn',
    { schema: { params: IdParams, response: { 200: LearnFindingResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toLearnDto(await learner.learn(workspaceId, req.params.id));
    },
  );
}
