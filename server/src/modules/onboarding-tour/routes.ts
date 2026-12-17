import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { OnboardingTourService } from './service.js';
import { OnboardingTourStarted, OnboardingTourState } from './schemas.js';

/**
 * onboarding-tour module. Reads the tour of a repository and starts its generation in the background.
 *   GET  /repos/:id/onboarding-tour -> the state and the stored tour (never calls a model or GitHub)
 *   POST /repos/:id/onboarding-tour -> 202 { status: 'generating' }; no body; 404; 409 repo_not_cloned
 */
export default async function onboardingTourRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new OnboardingTourService(container, app.log);

  app.get(
    '/repos/:id/onboarding-tour',
    { schema: { params: IdParams, response: { 200: OnboardingTourState } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.state(workspaceId, req.params.id);
    },
  );

  app.post(
    '/repos/:id/onboarding-tour',
    { schema: { params: IdParams, response: { 202: OnboardingTourStarted } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      await service.start(workspaceId, req.params.id);
      return reply.code(202).send({ status: 'generating' as const });
    },
  );
}
