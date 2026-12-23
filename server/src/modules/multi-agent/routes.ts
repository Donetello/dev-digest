import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { MultiAgentService } from './service.js';
import {
  AgentRunEstimate,
  MultiAgentRun,
  MultiAgentRunStart,
  MultiAgentRunStarted,
  MultiAgentRunSummary,
  MultiRunListQuery,
  toEstimateDto,
  toMultiRunDto,
  toMultiRunSummaryDto,
  toStartedDto,
} from './schemas.js';

/**
 * multi-agent module: several agents on one PR.
 *   GET  /agents/run-estimates        -> expected duration and cost per agent
 *   POST /pulls/:id/multi-agent-run   -> 202; starts the agents in parallel; 10 per minute
 *   GET  /multi-agent-runs/:id        -> one run: columns, locations, totals; no model
 *   GET  /repos/:id/multi-agent-runs  -> the 10 newest runs of a repository (`?pr_id=`)
 */
export default async function multiAgentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new MultiAgentService(container, app.log);

  app.get(
    '/agents/run-estimates',
    { schema: { response: { 200: z.array(AgentRunEstimate) } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return (await service.estimates(workspaceId)).map(toEstimateDto);
    },
  );

  app.post(
    '/pulls/:id/multi-agent-run',
    {
      schema: { params: IdParams, body: MultiAgentRunStart, response: { 202: MultiAgentRunStarted } },
      // Each call fans out to up to 8 paid reviews; the limit of `/pulls/:id/review`.
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const started = await service.start(workspaceId, req.params.id, req.body.agent_ids, req.log);
      return reply.code(202).send(toStartedDto(started));
    },
  );

  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: IdParams, response: { 200: MultiAgentRun } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toMultiRunDto(await service.read(workspaceId, req.params.id));
    },
  );

  app.get(
    '/repos/:id/multi-agent-runs',
    {
      schema: {
        params: IdParams,
        querystring: MultiRunListQuery,
        response: { 200: z.array(MultiAgentRunSummary) },
      },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      const runs = await service.list(workspaceId, req.params.id, req.query.pr_id);
      return runs.map(toMultiRunSummaryDto);
    },
  );
}
