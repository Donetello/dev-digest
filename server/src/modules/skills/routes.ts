import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams, VersionParams } from '../_shared/schemas.js';
import { SkillsService } from './service.js';
import {
  CommunitySkillsQuery,
  CreateSkillBody,
  ImportSkillFileBody,
  ImportSkillUrlBody,
  UpdateSkillBody,
  toCommunitySkillDto,
  toSkillDetailDto,
  toSkillDto,
  toSkillImportPreviewDto,
  toSkillListItemDto,
  toSkillVersionDetailDto,
  toSkillVersionDto,
} from './schemas.js';

/**
 * Skills module (Skills Lab, M1).
 *   GET    /skills                                → list with agent counts
 *   GET    /skills/:id                            → one skill + agents using it
 *   POST   /skills                                → create (version 1)
 *   GET    /skills/community?q=&lang=&tag=        → curated catalog (static, with bodies)
 *   POST   /skills/import/preview                → fields of an uploaded .md/.zip (stores nothing)
 *   POST   /skills/import/url                    → fields of the .md/.zip/text at a URL (stores nothing)
 *   PATCH  /skills/:id                            → edit; a changed body adds a version
 *   DELETE /skills/:id                            → delete (links + versions cascade)
 *   GET    /skills/:id/versions                   → history, newest first
 *   GET    /skills/:id/versions/:version          → one version with its body
 *   POST   /skills/:id/versions/:version/restore  → new version with that body
 */
export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new SkillsService(app.container);

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return (await service.list(workspaceId)).map(toSkillListItemDto);
  });

  // Static segment: wins over `/skills/:id` in Fastify's router.
  app.get('/skills/community', { schema: { querystring: CommunitySkillsQuery } }, async (req) => {
    return service.listCommunity(req.query).map(toCommunitySkillDto);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const { skill, agents } = await service.get(workspaceId, req.params.id);
    return toSkillDetailDto(skill, agents);
  });

  app.post('/skills', { schema: { body: CreateSkillBody } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.create(workspaceId, req.body);
    reply.status(201);
    return toSkillDto(skill);
  });

  // base64 of a 1 MB file is ~1.4 MB, above the global 1 MiB body limit.
  app.post('/skills/import/preview', { bodyLimit: 1_500_000, schema: { body: ImportSkillFileBody } }, async (req) => {
    const draft = service.previewImport({
      fileName: req.body.file_name,
      content: Buffer.from(req.body.content_base64, 'base64'),
    });
    return toSkillImportPreviewDto(draft);
  });

  app.post('/skills/import/url', { schema: { body: ImportSkillUrlBody } }, async (req) => {
    return toSkillImportPreviewDto(await service.previewImportFromUrl(req.body.url));
  });

  app.patch('/skills/:id', { schema: { params: IdParams, body: UpdateSkillBody } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return toSkillDto(await service.update(workspaceId, req.params.id, req.body));
  });

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    await service.delete(workspaceId, req.params.id);
    return { ok: true };
  });

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const { current, versions } = await service.listVersions(workspaceId, req.params.id);
    return versions.map((v) => toSkillVersionDto(v, current));
  });

  app.get('/skills/:id/versions/:version', { schema: { params: VersionParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const { current, version } = await service.getVersion(workspaceId, req.params.id, req.params.version);
    return toSkillVersionDetailDto(version, current);
  });

  app.post('/skills/:id/versions/:version/restore', { schema: { params: VersionParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return toSkillDto(await service.restore(workspaceId, req.params.id, req.params.version));
  });
}
