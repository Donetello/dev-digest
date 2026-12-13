import { describe, it, expect } from 'vitest';
import { BlastRadius } from '@devdigest/shared';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockAuthProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import type { BlastRepo } from '../src/modules/blast/ports.js';
import { BlastRadiusResponse } from '../src/modules/blast/schemas.js';

/**
 * GET /pulls/:id/blast without a database: the repository and the repo-intel
 * facade are in-memory fakes injected through the container overrides.
 */
const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const PR_ID = '11111111-1111-4111-8111-111111111111';
const EMPTY_PR_ID = '22222222-2222-4222-8222-222222222222';

const blast: BlastRepo = {
  async getPull(_workspaceId, prId) {
    return prId === PR_ID || prId === EMPTY_PR_ID
      ? { id: prId, repoId: '33333333-3333-4333-8333-333333333333' }
      : undefined;
  },
  async listChangedFiles(prId) {
    return prId === PR_ID ? ['src/lib/rate.ts'] : [];
  },
};

let facadeCalls = 0;
const repoIntel = {
  async getBlastRadius() {
    facadeCalls += 1;
    return {
      changedSymbols: [{ file: 'src/lib/rate.ts', name: 'rateLimit', kind: 'function' }],
      callers: [
        { file: 'src/api/items.ts', symbol: 'listItems', viaSymbol: 'rateLimit', line: 12, rank: 2 },
        { file: 'src/jobs/reset.ts', symbol: 'resetAll', viaSymbol: 'rateLimit', line: 4, rank: 1 },
      ],
      impactedEndpoints: ['GET /api/items'],
      factsByFile: {
        'src/api/items.ts': { endpoints: ['GET /api/items'], crons: [] },
        'src/jobs/reset.ts': { endpoints: [], crons: ['0 0 * * *'] },
      },
      degraded: false,
    };
  },
  async getIndexState() {
    return { lastIndexedSha: 'abc123' };
  },
} as unknown as RepoIntel;

async function makeApp() {
  return buildApp({
    config,
    overrides: { auth: new MockAuthProvider(), blast, repoIntel },
  });
}

describe('GET /pulls/:id/blast (no DB)', () => {
  it('200: a body valid for both the shared contract and the response schema', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${PR_ID}/blast` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(() => BlastRadius.parse(body)).not.toThrow();
    const parsed = BlastRadiusResponse.parse(body);
    expect(parsed.degraded).toBe(false);
    expect(parsed.reason).toBeNull();
    expect(parsed.indexed_sha).toBe('abc123');
    expect(parsed.stats).toEqual({ symbols: 1, callers: 2, endpoints: 1, crons: 1 });
    const group = parsed.downstream[0]!;
    expect(group.symbol).toBe('rateLimit');
    expect(group.callers.map((c) => `${c.file}:${c.line}`)).toEqual(['src/api/items.ts:12', 'src/jobs/reset.ts:4']);
    expect(group.endpoints_affected).toEqual(['GET /api/items']);
    expect(group.crons_affected).toEqual(['0 0 * * *']);
    await app.close();
  });

  it('404 with the error envelope for an unknown PR', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/pulls/44444444-4444-4444-8444-444444444444/blast' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    await app.close();
  });

  it('422 for an id that is not a uuid', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/blast' });
    expect(res.statusCode).toBe(422);
    await app.close();
  });

  it('PR without stored files: 200, degraded no_pr_files, facade not called', async () => {
    const before = facadeCalls;
    const app = await makeApp();
    const res = await app.inject({ method: 'GET', url: `/pulls/${EMPTY_PR_ID}/blast` });
    expect(res.statusCode).toBe(200);
    const body = BlastRadiusResponse.parse(res.json());
    expect(body.degraded).toBe(true);
    expect(body.reason).toBe('no_pr_files');
    expect(facadeCalls).toBe(before);
    await app.close();
  });
});
