import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider, MockSecretsProvider } from '../src/adapters/mocks.js';

/**
 * Per-route rate limits of the eval run starters, without a database. The app is built with
 * NODE_ENV=development: under `test` the rate-limit plugin is not registered (`app.ts`).
 * An invalid body ends at 422 in validation, after the rate-limit hook and before any handler,
 * so nothing reaches the DB or an LLM (all-agents has an empty body: its handler fails without a DB, still counted).
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'development' } as NodeJS.ProcessEnv);
const ID = '11111111-1111-4111-8111-111111111111';

async function makeApp() {
  return buildApp({ config, overrides: { auth: new MockAuthProvider(), secrets: new MockSecretsProvider({}) } });
}

async function codes(url: string, payload: Record<string, unknown>, n: number) {
  const app = await makeApp();
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((await app.inject({ method: 'POST', url, payload })).statusCode);
  return out;
}

describe('eval run starters rate limit', () => {
  it('agent runs: the sixth start within a minute gets 429', async () => {
    expect(await codes(`/agents/${ID}/eval-runs`, { trials: 0 }, 6)).toEqual([422, 422, 422, 422, 422, 429]);
  });

  it('skill runs: the sixth start within a minute gets 429', async () => {
    expect(await codes(`/skills/${ID}/eval-runs`, { trials: 0 }, 6)).toEqual([422, 422, 422, 422, 422, 429]);
  });

  it('all-agents: the third start within a minute gets 429', async () => {
    const res = await codes('/eval-runs/all-agents', {}, 3);
    expect(res.slice(0, 2).every((c) => c !== 429)).toBe(true);
    expect(res[2]).toBe(429);
  });
});
