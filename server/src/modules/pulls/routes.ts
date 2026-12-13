import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { PrMeta, PrDetail, PrReviewComment } from '@devdigest/shared';
import { PrCommentInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { PullsService } from './service.js';
import { PullLookupService } from './lookup-service.js';
import { PullNumberParams, PullRefResponse } from './schemas.js';

/**
 * F1 — pulls module. PR import via Octokit (list + per-PR detail).
 *   GET  /repos/:id/pulls    → list PRs for a repo (open + recently merged/closed,
 *                              synced from GitHub, persisted). `status` is GitHub's
 *                              merge state (open/merged/closed).
 *   GET  /repos/:id/pulls/:number → the stored PR's id by number; read-only, no GitHub, no writes
 *   POST /repos/:id/poll     → MANUAL sync of the PR list; bumps last_polled_at
 *   GET  /pulls/:id          → full PR detail (diff/files, commits, body, linked issue)
 *   GET  /pulls/:id/comments → inline review comments, live from GitHub
 *   POST /pulls/:id/comments → create an inline review comment on GitHub
 *
 * Import is idempotent (unique repo_id+number). Review trigger is MANUAL
 * and owned by A2 — this module only imports/reads. Logic lives in
 * `service.ts`, queries in `repository.ts`.
 */
export default async function pullsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new PullsService(container, app.log);
  const lookup = new PullLookupService(container);

  app.get('/repos/:id/pulls', { schema: { params: IdParams } }, async (req): Promise<PrMeta[]> => {
    const { workspaceId } = await getContext(container, req);
    return service.listForRepo(workspaceId, req.params.id);
  });

  app.get(
    '/repos/:id/pulls/:number',
    { schema: { params: PullNumberParams, response: { 200: PullRefResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return lookup.get(workspaceId, req.params.id, req.params.number);
    },
  );

  app.post('/repos/:id/poll', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const { synced } = await service.pollRepo(workspaceId, req.params.id);
    // NOTE: no review is triggered here — manual trigger only.
    return { synced, reviewTriggered: false };
  });

  app.get('/pulls/:id', { schema: { params: IdParams } }, async (req): Promise<PrDetail> => {
    const { workspaceId } = await getContext(container, req);
    return service.getDetail(workspaceId, req.params.id);
  });

  app.get(
    '/pulls/:id/comments',
    { schema: { params: IdParams } },
    async (req): Promise<PrReviewComment[]> => {
      const { workspaceId } = await getContext(container, req);
      return service.listComments(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/comments',
    { schema: { params: IdParams, body: PrCommentInput } },
    async (req): Promise<PrReviewComment> => {
      const { workspaceId } = await getContext(container, req);
      return service.postComment(workspaceId, req.params.id, req.body);
    },
  );
}
