import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  console.warn('[boundary-validation] Docker not available — skipping integration tests.');
}

/**
 * S-15 — validation at the HTTP boundary. Invalid input must be a 422 from the
 * route schema, never a 500 from Postgres; everything the client really sends
 * must keep working exactly as before.
 */
d('S-15 boundary validation', () => {
  let pg: PgFixture;
  let app: FastifyInstance;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  const reviewUrl = () => `/pulls/${randomUUID()}/review`;

  describe('POST /pulls/:id/review', () => {
    it('a malformed agentId is a 422, not a 500 from Postgres', async () => {
      const res = await app.inject({ method: 'POST', url: reviewUrl(), payload: { agentId: 'x' } });
      expect(res.statusCode).toBe(422);
      expect(res.json().error.code).toBe('validation_error');
    });

    it('a wrongly typed body is rejected by the route schema (fastify validation details)', async () => {
      const res = await app.inject({ method: 'POST', url: reviewUrl(), payload: { all: 'yes' } });
      expect(res.statusCode).toBe(422);
      // Route-schema failures carry Fastify's validation entries (instancePath),
      // a hand-written `.parse` carries raw zod issues (path) instead.
      expect(res.json().error.details[0]).toHaveProperty('instancePath', '/all');
    });

    it('an unknown but well-formed agentId is still a 404', async () => {
      const res = await app.inject({
        method: 'POST',
        url: reviewUrl(),
        payload: { agentId: randomUUID() },
      });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.message).toBe('Agent not found');
    });

    it('an empty object and a missing body keep answering 400 invalid_run_request', async () => {
      const empty = await app.inject({ method: 'POST', url: reviewUrl(), payload: {} });
      expect(empty.statusCode).toBe(400);
      expect(empty.json().error.code).toBe('invalid_run_request');

      const none = await app.inject({ method: 'POST', url: reviewUrl() });
      expect(none.statusCode).toBe(400);
      expect(none.json().error.code).toBe('invalid_run_request');
    });

    it('{all:true} and extra keys are still accepted (reaches the handler: PR not found)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: reviewUrl(),
        payload: { all: true, somethingElse: 1 },
      });
      expect(res.statusCode).toBe(404);
    });
  });

  describe('agents payload (one schema, same accepted bodies)', () => {
    // Exactly what CreateAgentModal sends.
    const clientCreate = {
      name: 'Boundary Agent',
      description: '',
      provider: 'openai',
      model: 'gpt-4o-mini',
      system_prompt: 'Review the diff.',
    };

    it('POST /agents accepts the client body and applies the same defaults', async () => {
      const res = await app.inject({ method: 'POST', url: '/agents', payload: clientCreate });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({
        ...clientCreate,
        enabled: true,
        version: 1,
        strategy: 'single-pass',
        ci_fail_on: 'critical',
        repo_intel: true,
      });
    });

    it('POST /agents accepts every optional field', async () => {
      const full = {
        ...clientCreate,
        name: 'Boundary Agent (full)',
        description: 'd',
        output_schema: { type: 'object' },
        strategy: 'map-reduce',
        ci_fail_on: 'never',
        repo_intel: false,
        enabled: false,
      };
      const res = await app.inject({ method: 'POST', url: '/agents', payload: full });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject(full);
    });

    it('POST /agents rejects a missing or empty required field with 422', async () => {
      for (const payload of [
        { ...clientCreate, name: '' },
        { ...clientCreate, model: '' },
        { ...clientCreate, system_prompt: '' },
        { ...clientCreate, provider: 'nope' },
        { name: 'only a name' },
      ]) {
        const res = await app.inject({ method: 'POST', url: '/agents', payload });
        expect(res.statusCode).toBe(422);
      }
    });

    it('PUT /agents/:id accepts the ConfigTab patch and a single-field toggle', async () => {
      const created = await app.inject({ method: 'POST', url: '/agents', payload: clientCreate });
      const id = created.json().id as string;

      // Exactly what ConfigTab.save sends.
      const patch = {
        name: 'Renamed',
        description: 'desc',
        provider: 'anthropic',
        model: 'claude-3-5-haiku-latest',
        system_prompt: 'New prompt',
        strategy: 'map-reduce',
        ci_fail_on: 'warning',
        repo_intel: false,
        enabled: true,
      };
      const saved = await app.inject({ method: 'PUT', url: `/agents/${id}`, payload: patch });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toMatchObject({ ...patch, version: 2 });

      const toggled = await app.inject({
        method: 'PUT',
        url: `/agents/${id}`,
        payload: { enabled: false },
      });
      expect(toggled.statusCode).toBe(200);
      // A partial update must not reset the other fields to schema defaults.
      expect(toggled.json()).toMatchObject({ ...patch, enabled: false, version: 2 });

    });

    it('PUT /agents/:id with nothing to update is a 422, not a 500 from an empty UPDATE', async () => {
      const created = await app.inject({
        method: 'POST',
        url: '/agents',
        payload: { ...clientCreate, name: 'Empty Patch Agent' },
      });
      const id = created.json().id as string;
      for (const payload of [{}, { unknown_field: 1 }]) {
        const res = await app.inject({ method: 'PUT', url: `/agents/${id}`, payload });
        expect(res.statusCode).toBe(422);
        expect(res.json().error.code).toBe('validation_error');
      }
    });

    it('POST /agents/:id/skills rejects more than 100 skill ids with 422', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/agents/${randomUUID()}/skills`,
        payload: { skill_ids: Array.from({ length: 101 }, () => randomUUID()) },
      });
      expect(res.statusCode).toBe(422);
    });

    it('PUT /agents/:id rejects an empty name with 422', async () => {
      const res = await app.inject({
        method: 'PUT',
        url: `/agents/${randomUUID()}`,
        payload: { name: '' },
      });
      expect(res.statusCode).toBe(422);
    });
  });
});
