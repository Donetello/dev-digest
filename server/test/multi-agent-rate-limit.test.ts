import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider, MockSecretsProvider } from '../src/adapters/mocks.js';

/**
 * The rate limit of the multi-agent start, without a database. The app is built with
 * NODE_ENV=development: under `test` the rate-limit plugin is not registered (`app.ts`).
 * An invalid body ends at 422 in validation, after the rate-limit hook and before the handler.
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'development' } as NodeJS.ProcessEnv);
const ID = '11111111-1111-4111-8111-111111111111';

describe('multi-agent start rate limit', () => {
  it('the eleventh start within a minute gets 429', async () => {
    const app = await buildApp({
      config,
      overrides: { auth: new MockAuthProvider(), secrets: new MockSecretsProvider({}) },
    });
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) {
      const res = await app.inject({
        method: 'POST',
        url: `/pulls/${ID}/multi-agent-run`,
        payload: { agent_ids: [] },
      });
      codes.push(res.statusCode);
    }
    expect(codes).toEqual([...Array<number>(10).fill(422), 429]);
    await app.close();
  });
});
