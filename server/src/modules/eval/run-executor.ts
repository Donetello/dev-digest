import type { LLMProvider } from '@devdigest/shared';
import { reviewPullRequest } from '@devdigest/reviewer-core';
import { parseUnifiedDiff } from '../../platform/diff-parser.js';
import { evalTaskLine } from './domain/prompt.js';
import { aggregateRun, scoreTrial } from './domain/scoring.js';
import { TRIAL_DEADLINE_MS } from './domain/types.js';
import type { CaseSnapshot, RunRecord, TrialResultRecord } from './domain/types.js';
import type { EvalDeps, Log } from './ports.js';

export interface ExecuteContext {
  llm: LLMProvider;
  /** Resolved skill blocks (text), already chosen by the run service. */
  skillBlocks: string[];
  isCancelled(): boolean;
}

/** How often a waiting trial looks at the cancel flag, ms. */
const CANCEL_POLL_MS = 250;
const MAX_ERROR_CHARS = 500;

class TrialAbort extends Error {
  constructor(readonly kind: 'timeout' | 'cancelled') {
    super(kind);
    this.name = kind === 'timeout' ? 'TrialTimeout' : 'TrialCancelled';
  }
}

/**
 * Runs the frozen cases of one eval run: one `reviewPullRequest` per case and trial, scored by
 * pure domain code. Works only on `run.cases_snapshot` and the run's own config fields, so edits
 * made after the start change nothing. Creates no `agent_runs`, `reviews` or `findings`.
 */
export class EvalRunExecutor {
  constructor(
    private deps: EvalDeps,
    private log: Log,
  ) {}

  async execute(run: RunRecord, ctx: ExecuteContext): Promise<void> {
    const repo = this.deps.evalRepo;

    for (const c of run.casesSnapshot) {
      for (let trial = 1; trial <= run.trials; trial++) {
        if (ctx.isCancelled()) return;
        const result = await this.runTrial(run, c, trial, ctx);
        // Cancelled while the model was answering: the answer is dropped, nothing is written.
        if (ctx.isCancelled()) return;
        if (result.status === 'error') {
          this.log.warn({ runId: run.id, caseId: c.id, code: result.code ?? 'Error' }, 'eval: case trial error');
        }
        if (!(await repo.recordTrialResult(run.id, stripCode(result)))) return;
      }
    }

    const results = await repo.listResults(run.id);
    const agg = aggregateRun(results, run.trials);
    const durationMs = Date.now() - run.startedAt.getTime();
    const applied = await repo.finishRun(run.id, {
      status: agg.status,
      error: agg.error,
      recall: agg.recall,
      precision: agg.precision,
      groundingPassRate: agg.grounding_pass_rate,
      invalidCitations: agg.invalid_citations,
      unlabelled: agg.unlabelled,
      casesTotal: run.casesSnapshot.length,
      casesPassed: agg.cases_passed,
      casesError: agg.cases_error,
      costUsd: agg.cost_usd,
      durationMs,
      finishedAt: new Date(),
    });
    if (applied) {
      this.log.info(
        {
          runId: run.id,
          ownerKind: run.owner.kind,
          ownerId: run.owner.id,
          status: agg.status,
          completed: results.length,
          total: run.caseTrialsTotal,
          durationMs,
        },
        'eval: run finished',
      );
    }
  }

  private async runTrial(
    run: RunRecord,
    c: CaseSnapshot,
    trial: number,
    ctx: ExecuteContext,
  ): Promise<TrialResultRecord & { code?: string }> {
    const started = Date.now();
    const mustFindTotal = c.expectations.filter((e) => e.kind === 'must_find').length;
    const base = { runId: run.id, caseId: c.id, caseRevision: c.revision, trial };

    let deadlinePassed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    const guards = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        deadlinePassed = true;
        reject(new TrialAbort('timeout'));
      }, TRIAL_DEADLINE_MS);
      poll = setInterval(() => {
        if (ctx.isCancelled()) reject(new TrialAbort('cancelled'));
      }, CANCEL_POLL_MS);
    });
    guards.catch(() => {});

    const call = reviewPullRequest({
      systemPrompt: run.systemPrompt,
      model: run.model,
      diff: parseUnifiedDiff(c.input_diff),
      llm: ctx.llm,
      strategy: run.strategy,
      task: evalTaskLine(c.pr_meta.title),
      sessionId: `eval:${run.id}`,
      // Stops map-reduce from sending a further chunk once the run is cancelled or out of time.
      checkCancelled: () => {
        if (ctx.isCancelled()) throw new TrialAbort('cancelled');
        if (deadlinePassed) throw new TrialAbort('timeout');
      },
      ...(ctx.skillBlocks.length > 0 ? { skills: ctx.skillBlocks } : {}),
      ...(c.pr_meta.description ? { prDescription: c.pr_meta.description } : {}),
    });
    // The outcome of an abandoned call is ignored, but must not become an unhandled rejection.
    call.catch(() => {});

    try {
      const outcome = await Promise.race([call, guards]);
      const s = scoreTrial({
        expectations: c.expectations,
        grounded: outcome.review.findings,
        dropped: outcome.dropped,
      });
      return {
        ...base,
        status: s.passed ? 'passed' : 'failed',
        error: null,
        grounded: s.grounded,
        dropped: s.dropped,
        foundExpectationIds: s.foundIds,
        returned: s.returned,
        mustFindTotal: s.mustFindTotal,
        mustFindFound: s.mustFindFound,
        tp: s.tp,
        violations: s.violations,
        unlabelled: s.unlabelled,
        durationMs: Date.now() - started,
        costUsd: outcome.costUsd,
        finishedAt: new Date(),
      };
    } catch (err) {
      const abort = err instanceof TrialAbort ? err : undefined;
      const message = abort?.kind === 'timeout' ? 'timeout' : errorText(err);
      return {
        ...base,
        status: 'error',
        error: message,
        grounded: [],
        dropped: [],
        foundExpectationIds: [],
        returned: 0,
        mustFindTotal,
        mustFindFound: 0,
        tp: 0,
        violations: 0,
        unlabelled: 0,
        durationMs: Date.now() - started,
        costUsd: null,
        finishedAt: new Date(),
        code: abort?.kind === 'timeout' ? 'timeout' : errName(err),
      };
    } finally {
      clearTimeout(timer);
      clearInterval(poll);
    }
  }
}

function stripCode(r: TrialResultRecord & { code?: string }): TrialResultRecord {
  const { code: _code, ...rest } = r;
  return rest;
}

function errorText(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  return m.length > MAX_ERROR_CHARS ? `${m.slice(0, MAX_ERROR_CHARS)}...` : m || 'error';
}

function errName(err: unknown): string {
  return err instanceof Error && err.name ? err.name : 'Error';
}
