import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { EvalCasesService } from './service.js';
import { EvalRunService } from './run-service.js';
import { EvalReadService } from './read-service.js';
import {
  EvalCompareQuery,
  EvalDashboard,
  EvalRunComparison,
  EvalRunListResponse,
  EvalRunsQuery,
  toComparisonDto,
  toDashboardDto,
  toRunDetailDto,
  toRunSummaryDto,
  EmptyBody,
  EvalRun,
  EvalRunAllResult,
  EvalRunStartBody,
  SkillEvalRunStartBody,
  toRunAllDto,
  toRunDto,
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseList,
  EvalCaseUpdate,
  EvalCasesQuery,
  EvalExpectationInput,
  toCaseDto,
  toCaseListDto,
  toDraftDto,
} from './schemas.js';

/**
 * eval module: regression cases of agents and skills, and their runs.
 *   GET    /findings/:id/eval-case-draft  -> prefilled "add to eval" data from a decided finding
 *   GET    /eval-cases?owner_kind&owner_id -> the cases of an agent or a skill + dataset version
 *   GET    /eval-cases/:id, POST /eval-cases, PUT /eval-cases/:id, DELETE /eval-cases/:id
 *   POST   /eval-cases/:id/expectations   -> add one expectation to a case
 *   POST   /agents/:id/eval-runs, /skills/:id/eval-runs -> start a run (202)
 *   POST   /eval-runs/all-agents          -> one run per ready agent (202)
 *   POST   /eval-runs/:id/cancel          -> cancel a running run
 */
export default async function evalRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const cases = new EvalCasesService(container, app.log);
  const runs = new EvalRunService(container, app.log);
  const reads = new EvalReadService(container);

  app.get(
    '/findings/:id/eval-case-draft',
    { schema: { params: IdParams, response: { 200: EvalCaseDraft } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toDraftDto(await cases.draft(workspaceId, req.params.id));
    },
  );

  app.get(
    '/eval-cases',
    { schema: { querystring: EvalCasesQuery, response: { 200: EvalCaseList } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const { owner_kind, owner_id } = req.query;
      return toCaseListDto(await cases.list(workspaceId, { kind: owner_kind, id: owner_id }));
    },
  );

  app.get('/eval-cases/:id', { schema: { params: IdParams, response: { 200: EvalCase } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return toCaseDto(await cases.get(workspaceId, req.params.id));
  });

  app.post(
    '/eval-cases',
    { schema: { body: EvalCaseCreate, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const b = req.body;
      const created = await cases.create(
        workspaceId,
        { kind: b.owner_kind, id: b.owner_id },
        {
          name: b.name,
          inputDiff: b.input_diff,
          prMeta: b.pr_meta,
          expectations: b.expectations,
          sourceFindingId: b.source_finding_id,
        },
      );
      reply.code(201);
      return toCaseDto(created);
    },
  );

  app.put(
    '/eval-cases/:id',
    { schema: { params: IdParams, body: EvalCaseUpdate, response: { 200: EvalCase } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const b = req.body;
      return toCaseDto(
        await cases.update(workspaceId, req.params.id, {
          name: b.name,
          inputDiff: b.input_diff,
          prMeta: b.pr_meta,
          expectations: b.expectations,
        }),
      );
    },
  );

  app.post(
    '/eval-cases/:id/expectations',
    { schema: { params: IdParams, body: EvalExpectationInput, response: { 201: EvalCase } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const updated = await cases.appendExpectation(workspaceId, req.params.id, req.body);
      reply.code(201);
      return toCaseDto(updated);
    },
  );

  app.post(
    '/agents/:id/eval-runs',
    {
      schema: { params: IdParams, body: EvalRunStartBody, response: { 202: EvalRun } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const run = await runs.start(
        workspaceId,
        { kind: 'agent', id: req.params.id },
        { trials: req.body.trials, caseId: req.body.case_id },
      );
      reply.code(202);
      return toRunDto(run);
    },
  );

  app.post(
    '/skills/:id/eval-runs',
    {
      schema: { params: IdParams, body: SkillEvalRunStartBody, response: { 202: EvalRun } },
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const run = await runs.start(
        workspaceId,
        { kind: 'skill', id: req.params.id },
        { trials: req.body.trials, caseId: req.body.case_id, hostAgentId: req.body.host_agent_id },
      );
      reply.code(202);
      return toRunDto(run);
    },
  );

  app.post(
    '/eval-runs/all-agents',
    {
      schema: { body: EmptyBody, response: { 202: EvalRunAllResult } },
      // One call starts a run per ready agent, so it gets the tightest limit.
      config: { rateLimit: { max: 2, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const result = await runs.runAll(workspaceId);
      reply.code(202);
      return toRunAllDto(result);
    },
  );

  app.post(
    '/eval-runs/:id/cancel',
    { schema: { params: IdParams, body: EmptyBody, response: { 200: EvalRun } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toRunDto(await runs.cancel(workspaceId, req.params.id));
    },
  );

  app.get(
    '/eval-runs',
    { schema: { querystring: EvalRunsQuery, response: { 200: EvalRunListResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const { owner_kind, owner_id, since } = req.query;
      const list = await reads.listRuns(
        workspaceId,
        { kind: owner_kind, id: owner_id },
        since ? new Date(since) : undefined,
      );
      return list.map(toRunSummaryDto);
    },
  );

  app.get(
    '/eval-runs/compare',
    { schema: { querystring: EvalCompareQuery, response: { 200: EvalRunComparison } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toComparisonDto(await reads.compare(workspaceId, req.query.a, req.query.b));
    },
  );

  app.get('/eval-runs/:id', { schema: { params: IdParams, response: { 200: EvalRun } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return toRunDetailDto(await reads.getRun(workspaceId, req.params.id));
  });

  app.get('/eval/dashboard', { schema: { response: { 200: EvalDashboard } } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return toDashboardDto(await reads.dashboard(workspaceId));
  });

  app.delete('/eval-cases/:id', { schema: { params: IdParams } }, async (req, reply) => {
    const { workspaceId } = await getContext(container, req);
    await cases.remove(workspaceId, req.params.id);
    return reply.code(204).send();
  });
}
