import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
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

d('GET /runs/:id/result (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let seq = 0;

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
        github: new MockGitHubClient(),
        git: new MockGitClient({ diff: '' }),
        embedder: new MockEmbedder(),
        llm: { openai: new MockLLMProvider('openai'), openrouter: new MockLLMProvider('openai') },
      },
    });
  }

  async function setupPr() {
    const db = pg.handle.db;
    const name = `run-result-${seq++}`;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 14,
        title: 'Run result',
        author: 'marisa.koch',
        branch: 'feat/rr',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    return { repo: repo!, pr: pr! };
  }

  async function insertRun(values: Partial<typeof t.agentRuns.$inferInsert>) {
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, ...values })
      .returning();
    return run!;
  }

  it('returns a done run with its review, findings and the dismissed flag', async () => {
    const app = await makeApp();
    const { repo, pr } = await setupPr();
    const [agent] = await pg.handle.db.select().from(t.agents).limit(1);
    const run = await insertRun({ prId: pr.id, agentId: agent!.id, status: 'done', durationMs: 1234 });
    const [review] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId, prId: pr.id, agentId: agent!.id, runId: run.id, kind: 'review', verdict: 'request_changes', score: 62 })
      .returning();
    await pg.handle.db.insert(t.findings).values(
      [1, 2, 3].map((n) => ({
        reviewId: review!.id,
        file: 'src/a.ts',
        startLine: n,
        endLine: n,
        severity: 'major',
        category: 'bug',
        title: `Finding ${n}`,
        rationale: 'Because',
        confidence: 0.8,
        dismissedAt: n === 2 ? new Date() : null,
      })),
    );

    const res = await app.inject({ method: 'GET', url: `/runs/${run.id}/result` });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('done');
    expect(body.pr_number).toBe(14);
    expect(body.repo_full_name).toBe(repo.fullName);
    expect(body.agent_name).toBe(agent!.name);
    expect(body.review.verdict).toBe('request_changes');
    expect(body.review.score).toBe(62);
    expect(body.review.findings).toHaveLength(3);
    expect(body.review.findings.filter((f: { dismissed: boolean }) => f.dismissed)).toHaveLength(1);
    await app.close();
  });

  it('returns review null for a running run', async () => {
    const app = await makeApp();
    const { pr } = await setupPr();
    const run = await insertRun({ prId: pr.id, status: 'running' });
    const body = (await app.inject({ method: 'GET', url: `/runs/${run.id}/result` })).json();
    expect(body.status).toBe('running');
    expect(body.review).toBeNull();
    await app.close();
  });

  it('returns the error text of a failed run', async () => {
    const app = await makeApp();
    const { pr } = await setupPr();
    const run = await insertRun({ prId: pr.id, status: 'failed', error: 'model key missing' });
    const body = (await app.inject({ method: 'GET', url: `/runs/${run.id}/result` })).json();
    expect(body.status).toBe('failed');
    expect(body.error).toBe('model key missing');
    await app.close();
  });

  it('reports a null status as unknown', async () => {
    const app = await makeApp();
    const { pr } = await setupPr();
    const run = await insertRun({ prId: pr.id, status: null });
    const body = (await app.inject({ method: 'GET', url: `/runs/${run.id}/result` })).json();
    expect(body.status).toBe('unknown');
    await app.close();
  });

  it('answers 404 for a run of another workspace', async () => {
    const app = await makeApp();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'Other' }).returning();
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId: other!.id, status: 'done' })
      .returning();
    const res = await app.inject({ method: 'GET', url: `/runs/${run!.id}/result` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    await app.close();
  });

  it('answers 404 for a random uuid and 422 for a malformed id', async () => {
    const app = await makeApp();
    expect((await app.inject({ method: 'GET', url: `/runs/${randomUUID()}/result` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/runs/not-a-uuid/result' })).statusCode).toBe(422);
    await app.close();
  });

  it('returns null PR fields for a run without a PR', async () => {
    const app = await makeApp();
    const run = await insertRun({ prId: null, status: 'done' });
    const res = await app.inject({ method: 'GET', url: `/runs/${run.id}/result` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pr_id).toBeNull();
    expect(body.pr_number).toBeNull();
    expect(body.repo_full_name).toBeNull();
    await app.close();
  });
});
