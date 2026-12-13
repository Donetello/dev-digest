import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { BlastRadius, type GitHubClient, type LLMProvider } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockEmbedder, MockGitClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import { RepoIntelRepository } from '../src/modules/repo-intel/repository.js';
import { INDEXER_VERSION } from '../src/modules/repo-intel/constants.js';
import { BlastRadiusResponse } from '../src/modules/blast/schemas.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/** A client that fails on any call: the blast route must reach neither GitHub nor a model. */
function throwing<T extends object>(what: string): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      if (prop === 'then') return undefined;
      return () => {
        throw new Error(`${what}.${String(prop)} must not be called by GET /pulls/:id/blast`);
      };
    },
  });
}

const DECL = 'src/lib/rate.ts';
const CALLERS = ['src/api/items.ts', 'src/api/users.ts', 'src/jobs/reset.ts'];

let repoSeq = 0;
async function setupPr(db: PgFixture['handle']['db'], workspaceId: string, files: string[]) {
  const name = `blast-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 9,
      title: 'Blast',
      author: 'marisa.koch',
      branch: 'feat/blast',
      base: 'main',
      headSha: 'head1',
      status: 'needs_review',
    })
    .returning();
  if (files.length > 0) {
    await db.insert(t.prFiles).values(files.map((path) => ({ prId: pr!.id, path, patch: null })));
  }
  return { repo: repo!, pr: pr! };
}

async function seedIndex(db: PgFixture['handle']['db'], repoId: string) {
  const intel = new RepoIntelRepository(db);
  await intel.upsertIndexState({
    repoId,
    lastIndexedSha: 'abc123',
    indexerVersion: INDEXER_VERSION,
    status: 'full',
    filesIndexed: 4,
    filesSkipped: 0,
    stats: {},
  });
  await intel.insertSymbols([
    { repoId, path: DECL, name: 'rateLimit', kind: 'function', line: 3, endLine: 9, exported: true, signature: null, contentHash: 'h0' },
    ...CALLERS.map((path, i) => ({
      repoId,
      path,
      name: ['listItems', 'listUsers', 'resetAll'][i]!,
      kind: 'function',
      line: 1,
      endLine: 30,
      exported: true,
      signature: null,
      contentHash: `h${i + 1}`,
    })),
  ]);
  await intel.insertReferences([
    { repoId, fromPath: 'src/api/items.ts', toSymbol: 'rateLimit', line: 12, contentHash: 'r1' },
    { repoId, fromPath: 'src/api/users.ts', toSymbol: 'rateLimit', line: 8, contentHash: 'r2' },
    { repoId, fromPath: 'src/jobs/reset.ts', toSymbol: 'rateLimit', line: 4, contentHash: 'r3' },
    // A reference inside the declaration file itself: never a caller (P2.5).
    { repoId, fromPath: DECL, toSymbol: 'rateLimit', line: 7, contentHash: 'r4' },
  ]);
  await intel.replaceEdges(repoId, [
    ...CALLERS.map((fromFile) => ({ fromFile, toFile: DECL })),
    { fromFile: DECL, toFile: DECL },
  ]);
  await intel.resolveReferences(repoId, { reset: false });
  await intel.replaceFileRank(
    repoId,
    [DECL, ...CALLERS].map((filePath, i) => ({ filePath, pagerank: 0.1, hotness: 0, rank: 1 + i, percentile: 50 })),
  );
  await intel.replaceFileFacts(repoId, [
    { filePath: 'src/api/items.ts', endpoints: ['GET /api/items'], crons: [] },
    { filePath: 'src/jobs/reset.ts', endpoints: [], crons: ['0 3 * * *'] },
  ]);
}

d('GET /pulls/:id/blast (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp() {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: throwing<GitHubClient>('github'),
        git: new MockGitClient({ diff: '' }),
        embedder: new MockEmbedder(),
        llm: {
          openai: throwing<LLMProvider>('openai'),
          anthropic: throwing<LLMProvider>('anthropic'),
          openrouter: throwing<LLMProvider>('openrouter'),
        },
      },
    });
  }

  it('reads callers, endpoints and crons from the stored index, without GitHub or a model', async () => {
    const app = await makeApp();
    const { repo, pr } = await setupPr(pg.handle.db, workspaceId, [DECL]);
    await seedIndex(pg.handle.db, repo.id);

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/blast` });

    expect(res.statusCode).toBe(200);
    const raw = res.json();
    expect(() => BlastRadius.parse(raw)).not.toThrow();
    const body = BlastRadiusResponse.parse(raw);
    expect(body.degraded).toBe(false);
    expect(body.reason).toBeNull();
    expect(body.indexed_sha).toBe('abc123');
    const group = body.downstream.find((g) => g.symbol === 'rateLimit')!;
    expect(group.callers.length).toBeGreaterThanOrEqual(2);
    expect(group.callers.map((c) => c.file).sort()).toEqual([...CALLERS].sort());
    expect(group.callers.every((c) => c.line > 0)).toBe(true);
    expect(group.callers.map((c) => c.file)).not.toContain(DECL);
    expect(group.endpoints_affected).toEqual(['GET /api/items']);
    expect(group.crons_affected).toEqual(['0 3 * * *']);
    expect(body.stats).toEqual({ symbols: 1, callers: 3, endpoints: 1, crons: 1 });
    await app.close();
  });

  it('answers 404 for a PR of another workspace and for an unknown PR', async () => {
    const app = await makeApp();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const { pr } = await setupPr(pg.handle.db, other!.id, [DECL]);

    expect((await app.inject({ method: 'GET', url: `/pulls/${pr.id}/blast` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/blast` })).statusCode).toBe(404);
    await app.close();
  });

  it('a PR without stored files is a degraded no_pr_files map, not an error', async () => {
    const app = await makeApp();
    const { pr } = await setupPr(pg.handle.db, workspaceId, []);

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/blast` });

    expect(res.statusCode).toBe(200);
    const body = BlastRadiusResponse.parse(res.json());
    expect(body.degraded).toBe(true);
    expect(body.reason).toBe('no_pr_files');
    expect(body.downstream).toEqual([]);
    await app.close();
  });
});
