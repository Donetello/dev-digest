import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ProjectContextService } from './service.js';
import {
  AgentContext,
  ContextDocumentDetail,
  ContextDocumentList,
  ContextQuery,
  DocumentQuery,
  SetContextInput,
  SkillContext,
  toAgentContextDto,
  toDocumentDto,
  toListDto,
  toSkillContextDto,
} from './schemas.js';

/**
 * project-context module. Reads the repository's committed documents (`specs/`, `docs/`,
 * `insights/`) and keeps the sets attached to agents and skills. Never calls GitHub or a model.
 *   GET      /repos/:id/context            -> the document list of the repository
 *   GET      /repos/:id/context/document   -> one document's text (?path=, only a path of that list)
 *   GET, PUT /agents/:id/context           -> the agent's attached set (?repo_id=; body repo_id + paths)
 *   GET, PUT /skills/:id/context           -> the skill's attached set
 */
export default async function projectContextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new ProjectContextService(container, app.log);

  app.get(
    '/repos/:id/context',
    { schema: { params: IdParams, response: { 200: ContextDocumentList } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toListDto(await service.list(workspaceId, req.params.id));
    },
  );

  app.get(
    '/repos/:id/context/document',
    { schema: { params: IdParams, querystring: DocumentQuery, response: { 200: ContextDocumentDetail } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toDocumentDto(await service.document(workspaceId, req.params.id, req.query.path));
    },
  );

  app.get(
    '/agents/:id/context',
    { schema: { params: IdParams, querystring: ContextQuery, response: { 200: AgentContext } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toAgentContextDto(
        await service.getSet(workspaceId, { kind: 'agent', id: req.params.id }, req.query.repo_id),
      );
    },
  );

  app.put(
    '/agents/:id/context',
    { schema: { params: IdParams, body: SetContextInput, response: { 200: AgentContext } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toAgentContextDto(
        await service.putSet(workspaceId, { kind: 'agent', id: req.params.id }, req.body.repo_id, req.body.paths),
      );
    },
  );

  app.get(
    '/skills/:id/context',
    { schema: { params: IdParams, querystring: ContextQuery, response: { 200: SkillContext } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toSkillContextDto(
        await service.getSet(workspaceId, { kind: 'skill', id: req.params.id }, req.query.repo_id),
      );
    },
  );

  app.put(
    '/skills/:id/context',
    { schema: { params: IdParams, body: SetContextInput, response: { 200: SkillContext } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return toSkillContextDto(
        await service.putSet(workspaceId, { kind: 'skill', id: req.params.id }, req.body.repo_id, req.body.paths),
      );
    },
  );
}
