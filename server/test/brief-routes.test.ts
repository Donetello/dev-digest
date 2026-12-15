import { describe, it, expect } from 'vitest';
import { PrBriefStarted, PrBriefState } from '@devdigest/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider, MockSecretsProvider } from '../src/adapters/mocks.js';
import type { BriefRepo } from '../src/modules/reviews/ports.js';

/**
 * POST and GET /pulls/:id/brief without a database (AC-11, 404, 422). The app is built with
 * NODE_ENV=development: under `test` the rate-limit plugin is not registered (`app.ts`).
 * No key is configured, so every generation ends at once with `no_key`, no network.
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'development' } as NodeJS.ProcessEnv);

const PR_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

const briefs: BriefRepo = {
  getPull: async (_ws, id) =>
    id === PR_ID ? { id, number: 12, title: 't', headSha: 'h', lastReviewedSha: null, repo: { owner: 'acme', name: 'shop' } } : undefined,
  listFiles: async () => [],
  listReviews: async () => [],
  freshness: async () => ({ intentUpdatedAt: null, lastReviewAt: null }),
  read: async () => null,
  save: async () => true,
};

async function makeApp() {
  return buildApp({
    config,
    overrides: { auth: new MockAuthProvider(), secrets: new MockSecretsProvider({}), briefs },
  });
}

describe('PR brief routes (no DB)', () => {
  it('GET 200 with the state; POST 202 with the status', async () => {
    const app = await makeApp();
    const get = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/brief` });
    expect(get.statusCode).toBe(200);
    expect(PrBriefState.parse(get.json())).toEqual({ generating: false, last_failure: null, outdated_reasons: [], brief: null });
    const post = await app.inject({ method: 'POST', url: `/pulls/${PR_ID}/brief` });
    expect(post.statusCode).toBe(202);
    expect(PrBriefStarted.parse(post.json())).toEqual({ status: 'generating' });
  });

  it('AC-11: the sixth POST within a minute gets 429', async () => {
    const app = await makeApp();
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      codes.push((await app.inject({ method: 'POST', url: `/pulls/${PR_ID}/brief` })).statusCode);
    }
    expect(codes).toEqual([202, 202, 202, 202, 202, 429]);
  });

  it('404 not_found for an unknown PR', async () => {
    const app = await makeApp();
    for (const method of ['GET', 'POST'] as const) {
      const res = await app.inject({ method, url: `/pulls/${OTHER_ID}/brief` });
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('not_found');
    }
  });

  it('422 for an ID that is not a UUID', async () => {
    const app = await makeApp();
    for (const method of ['GET', 'POST'] as const) {
      expect((await app.inject({ method, url: '/pulls/not-a-uuid/brief' })).statusCode).toBe(422);
    }
  });
});
