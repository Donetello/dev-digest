import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { SmartDiff } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const FILES: { path: string; additions: number; deletions: number }[] = [
  { path: 'pnpm-lock.yaml', additions: 40, deletions: 10 },
  { path: 'README.md', additions: 2, deletions: 0 },
  { path: 'vitest.config.ts', additions: 1, deletions: 1 },
  { path: 'src/app.test.ts', additions: 6, deletions: 0 },
  { path: 'src/app.ts', additions: 12, deletions: 3 },
];
const TOTAL = FILES.reduce((n, f) => n + f.additions + f.deletions, 0);

let repoSeq = 0;
async function setupPr(db: PgFixture['handle']['db'], workspaceId: string) {
  const name = `smart-diff-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 7,
      title: 'Smart diff',
      author: 'marisa.koch',
      branch: 'feat/sd',
      base: 'main',
      headSha: 'a1b2c3d4',
      additions: 1,
      deletions: 0,
      filesCount: FILES.length,
      status: 'needs_review',
    })
    .returning();
  await db.insert(t.prFiles).values(FILES.map((f) => ({ prId: pr!.id, ...f, patch: null })));
  return pr!;
}

async function addReview(
  db: PgFixture['handle']['db'],
  workspaceId: string,
  prId: string,
  agentId: string,
  createdAt: Date,
  findings: { file: string; startLine: number; dismissed?: boolean }[],
) {
  const [review] = await db
    .insert(t.reviews)
    .values({ workspaceId, prId, agentId, kind: 'review', createdAt })
    .returning();
  if (findings.length === 0) return;
  await db.insert(t.findings).values(
    findings.map((f) => ({
      reviewId: review!.id,
      file: f.file,
      startLine: f.startLine,
      endLine: f.startLine,
      severity: 'major',
      category: 'bug',
      title: 'Something',
      rationale: 'Because',
      confidence: 0.9,
      dismissedAt: f.dismissed ? new Date() : null,
    })),
  );
}

d('GET /pulls/:id/smart-diff (Testcontainers pg)', () => {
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
    const openai = new MockLLMProvider('openai');
    const openrouter = new MockLLMProvider('openai');
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        git: new MockGitClient({ diff: '' }),
        embedder: new MockEmbedder(),
        llm: { openai, openrouter },
      },
    });
    return { app, openai, openrouter };
  }

  it('groups the files by role in display order, with the lines of the newest review of each agent', async () => {
    const { app, openai, openrouter } = await makeApp();
    const pr = await setupPr(pg.handle.db, workspaceId);
    const agentA = randomUUID();
    const agentB = randomUUID();
    await addReview(pg.handle.db, workspaceId, pr.id, agentA, new Date('2026-01-01T10:00:00Z'), [
      { file: 'src/app.ts', startLine: 5 },
    ]);
    await addReview(pg.handle.db, workspaceId, pr.id, agentA, new Date('2026-01-02T10:00:00Z'), [
      { file: 'src/app.ts', startLine: 9 },
      { file: 'src/app.ts', startLine: 12, dismissed: true },
    ]);
    await addReview(pg.handle.db, workspaceId, pr.id, agentB, new Date('2026-01-01T12:00:00Z'), [
      { file: 'src/app.ts', startLine: 9 },
      { file: 'src/gone.ts', startLine: 1 },
    ]);

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });

    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups.map((g) => g.role)).toEqual(['core', 'tests', 'wiring', 'docs', 'boilerplate']);
    const boilerplate = body.groups.find((g) => g.role === 'boilerplate')!;
    expect(boilerplate.files.map((f) => f.path)).toEqual(['pnpm-lock.yaml']);
    const core = body.groups.find((g) => g.role === 'core')!;
    expect(core.files).toEqual([{ path: 'src/app.ts', additions: 12, deletions: 3, finding_lines: [9] }]);
    expect(body.split_suggestion).toEqual({ too_big: false, total_lines: TOTAL, proposed_splits: [] });
    // No model is asked: the grouping is deterministic.
    expect(openai.calls).toHaveLength(0);
    expect(openrouter.calls).toHaveLength(0);
    await app.close();
  });

  it('groups a PR that was never reviewed, with no finding lines', async () => {
    const { app } = await makeApp();
    const pr = await setupPr(pg.handle.db, workspaceId);

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });

    expect(res.statusCode).toBe(200);
    const body = SmartDiff.parse(res.json());
    expect(body.groups).toHaveLength(5);
    expect(body.groups.flatMap((g) => g.files).every((f) => f.finding_lines.length === 0)).toBe(true);
    await app.close();
  });

  it('validates the id and answers 404 for a PR that does not exist', async () => {
    const { app } = await makeApp();

    expect((await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' })).statusCode).toBe(422);
    await app.close();
  });
});
