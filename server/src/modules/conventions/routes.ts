import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ConventionsService } from './service.js';
import { UpdateConventionBody, toConventionDto, toConventionListDto } from './schemas.js';

/**
 * Conventions module.
 *   GET   /repos/:id/conventions          → candidates + last scan time
 *   POST  /repos/:id/conventions/extract  → scan the repo (one LLM call), return the list
 *   PATCH /conventions/:id                → edit the rule and/or accept / reject / reset
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ConventionsService(app.container, app.log);

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return toConventionListDto(await service.list(workspaceId, req.params.id));
  });

  app.post('/repos/:id/conventions/extract', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return toConventionListDto(await service.extract(workspaceId, req.params.id));
  });

  app.patch('/conventions/:id', { schema: { params: IdParams, body: UpdateConventionBody } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return toConventionDto(await service.update(workspaceId, req.params.id, req.body));
  });
}
