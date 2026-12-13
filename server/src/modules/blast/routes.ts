import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BlastService } from './service.js';
import { BlastRadiusResponse, toBlastRadiusDto } from './schemas.js';

/**
 * blast module.
 *   GET /pulls/:id/blast → the PR's blast radius (changed symbols -> callers,
 *                          endpoints, crons) read from the stored repo-intel
 *                          index; reads only, never a model call
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new BlastService(container, app.log);

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastRadiusResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toBlastRadiusDto(await service.get(workspaceId, req.params.id));
    },
  );
}
