import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { AgentPerf, AgentStats, PeriodQuery, toPerformanceDto, toPeriod, toStatsDto } from './schemas.js';
import { PerformanceService } from './service.js';

/**
 * performance module: what the stored runs and decisions say about the agents (SPEC-06). Reads only.
 *   GET /agents/performance?from&to -> all agents of the workspace together
 *   GET /agents/:id/stats?from&to   -> one agent, with the same totals
 */
export default async function performanceRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new PerformanceService(container);

  app.get(
    '/agents/performance',
    { schema: { querystring: PeriodQuery, response: { 200: AgentPerf } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toPerformanceDto(await service.performance(workspaceId, toPeriod(req.query)));
    },
  );

  app.get(
    '/agents/:id/stats',
    { schema: { params: IdParams, querystring: PeriodQuery, response: { 200: AgentStats } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toStatsDto(await service.agentStats(workspaceId, req.params.id, toPeriod(req.query)));
    },
  );
}
