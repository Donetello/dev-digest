import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockClosingIssueReader,
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockGitRefReader,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,`;

const REVIEW_FIXTURE: Review = {
  verdict: 'comment',
  summary: 'ok',
  score: 90,
  findings: [],
};

const INTENT_FIXTURE = {
  intent: 'Add rate limiting to the public API.',
  in_scope: ['token bucket limiter'],
  out_of_scope: ['admin endpoints'],
  confidence: 'high',
};

const HEAD = 'a1b2c3d4';
const BODY = 'Implements [plan](specs/x/plan.md). Closes #7';

let repoSeq = 0;
async function setupPr(db: PgFixture['handle']['db'], workspaceId: string, body: string | null = BODY) {
  const name = `intent-api-${repoSeq++}`;
  const [repo] = await db
    .insert(t.repos)
    .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
    .returning();
  const [pr] = await db
    .insert(t.pullRequests)
    .values({
      workspaceId,
      repoId: repo!.id,
      number: 482,
      title: 'Add rate limiting',
      author: 'marisa.koch',
      branch: 'feat/rl',
      base: 'main',
      headSha: HEAD,
      additions: 1,
      deletions: 0,
      filesCount: 1,
      status: 'needs_review',
      body,
    })
    .returning();
  await db.insert(t.prFiles).values({
    prId: pr!.id,
    path: 'src/config.ts',
    additions: 1,
    deletions: 0,
    patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "sk_live_xxx",\n   redisUrl: x,',
  });
  await db.insert(t.prCommits).values({ prId: pr!.id, sha: HEAD, message: 'Add limiter', author: 'marisa.koch' });
  return { repo: repo!, pr: pr! };
}

/**
 * Every test builds its app with mock secrets and GitHub: the step must never reach
 * a real OpenRouter or GitHub with keys from `~/.devdigest/secrets.json`.
 */
async function makeApp(db: PgFixture['handle']['db'], opts: { withIntentModel?: boolean } = {}) {
  const withIntentModel = opts.withIntentModel ?? true;
  const schemas = { Review: REVIEW_FIXTURE, PrIntent: INTENT_FIXTURE };
  const reviewLlm = new MockLLMProvider('openai', { structuredBySchema: schemas });
  const intentLlm = new MockLLMProvider('openai', { structuredBySchema: schemas });
  const app = await buildApp({
    config: config(),
    db,
    overrides: {
      secrets: new MockSecretsProvider(),
      github: new MockGitHubClient(),
      git: new MockGitClient({ diff: DIFF }),
      embedder: new MockEmbedder(),
      gitRefReader: new MockGitRefReader({ [`${HEAD}:specs/x/plan.md`]: '# Plan\nRate limit the public API.' }),
      closingIssues: new MockClosingIssueReader([]),
      llm: { openai: reviewLlm, ...(withIntentModel ? { openrouter: intentLlm } : {}) },
    },
  });
  const reviewCalls = () =>
    reviewLlm.calls.filter((c) => c.method === 'completeStructured' && (c.req as { schemaName: string }).schemaName === 'Review');
  const intentCallsOn = (llm: MockLLMProvider) =>
    llm.calls.filter((c) => c.method === 'completeStructured' && (c.req as { schemaName: string }).schemaName === 'PrIntent');
  return { app, reviewLlm, intentLlm, reviewCalls, intentCalls: () => intentCallsOn(intentLlm), intentCallsOn };
}

const userMessageOf = (call: { req: unknown }): string =>
  (call.req as { messages: { role: string; content: string }[] }).messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join('\n');

/**
 * The run row turns `done` inside the review's transaction and the trace document is
 * saved right after it, so a trace read straight after `waitForPrRuns` can still be 404.
 */
async function traceOf(app: FastifyInstance, runId: string) {
  for (let i = 0; i < 100; i++) {
    const res = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
    if (res.statusCode === 200) return res.json();
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`trace of run ${runId} was not saved in time`);
}

async function newAgent(app: FastifyInstance, name: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/agents',
    payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' },
  });
  return res.json().id as string;
}

d('Intent layer: review step + routes (Testcontainers pg)', () => {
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

  it('AC1/AC3/AC6: a review derives, stores and uses the intent; a second review reads it from the cache', async () => {
    const { app, reviewCalls, intentCalls } = await makeApp(pg.handle.db);
    const { pr } = await setupPr(pg.handle.db, workspaceId);
    const agentId = await newAgent(app, 'IntentAgent');

    const first = (await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } })).json();
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(run!.status).toBe('done');

    const [row] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(row).toBeDefined();
    expect(row).toMatchObject({
      intent: INTENT_FIXTURE.intent,
      inScope: INTENT_FIXTURE.in_scope,
      outOfScope: INTENT_FIXTURE.out_of_scope,
      confidence: 'high',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      headSha: HEAD,
    });
    expect(row!.inputHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row!.tokensIn).toBeGreaterThan(0);
    expect(row!.costUsd).toBeGreaterThan(0);
    const sources = row!.sources as { kind: string; ref: string; status: string }[];
    expect(sources).toContainEqual(expect.objectContaining({ kind: 'doc', ref: 'specs/x/plan.md', status: 'read' }));
    expect(sources).toContainEqual(expect.objectContaining({ kind: 'issue', ref: '#7', status: 'read' }));

    // The review prompt carries the section, right after the PR description.
    expect(reviewCalls()).toHaveLength(1);
    const prompt = userMessageOf(reviewCalls()[0]!);
    expect(prompt).toContain('## PR intent');
    expect(prompt.indexOf('## PR intent')).toBeGreaterThan(prompt.indexOf('## PR description'));

    // The trace records it.
    const trace = await traceOf(app, first.runs[0].run_id);
    expect(trace.prompt_assembly.intent).not.toBeNull();
    expect(trace.prompt_assembly.intent).toContain(INTENT_FIXTURE.intent);
    expect(trace.log.some((l: { msg: string }) => l.msg.includes('PR intent ready'))).toBe(true);

    // The intent step's cost is stored with the intent, not added to the run.
    expect(run!.costUsd).toBeCloseTo(reviewCalls().length * 0.001, 10);

    // Second review of the unchanged PR: the model is not asked again.
    expect(intentCalls()).toHaveLength(1);
    const second = (await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } })).json();
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });
    expect(intentCalls()).toHaveLength(1);
    const trace2 = await traceOf(app, second.runs[0].run_id);
    expect(trace2.log.some((l: { msg: string }) => l.msg.includes('from cache'))).toBe(true);
    expect(userMessageOf(reviewCalls()[1]!)).toContain('## PR intent');

    await app.close();
  });

  it('AC7: with no key for the intent model the review runs, without the section, and says why', async () => {
    const { app, reviewCalls } = await makeApp(pg.handle.db, { withIntentModel: false });
    const { pr } = await setupPr(pg.handle.db, workspaceId);
    const agentId = await newAgent(app, 'NoKeyAgent');

    const res = (await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } })).json();
    const [run] = await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    expect(run!.status).toBe('done');
    expect(reviewCalls()).toHaveLength(1);
    expect(userMessageOf(reviewCalls()[0]!)).not.toContain('## PR intent');
    const trace = await traceOf(app, res.runs[0].run_id);
    expect(trace.prompt_assembly.intent ?? null).toBeNull();
    expect(trace.log.some((l: { msg: string }) => l.msg.includes('PR intent unavailable (no_model_key)'))).toBe(true);
    const rows = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(rows).toHaveLength(0);
    const reviews = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/reviews` })).json();
    expect(reviews).toHaveLength(1);

    await app.close();
  });

  it('AC8: GET never computes; stale follows the PR head; POST recomputes now; ids are validated', async () => {
    const { app, intentCalls } = await makeApp(pg.handle.db);
    const { pr } = await setupPr(pg.handle.db, workspaceId);

    // Before any review: nothing stored, nothing computed.
    const before = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` });
    expect(before.statusCode).toBe(200);
    expect(before.json()).toBeNull();
    expect(intentCalls()).toHaveLength(0);

    // After a review: the record, fresh.
    const agentId = await newAgent(app, 'GetAgent');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    const stored = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` })).json();
    expect(stored).toMatchObject({
      pr_id: pr.id,
      intent: INTENT_FIXTURE.intent,
      in_scope: INTENT_FIXTURE.in_scope,
      out_of_scope: INTENT_FIXTURE.out_of_scope,
      confidence: 'high',
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      head_sha: HEAD,
      stale: false,
    });
    expect(stored.sources).toContainEqual({ kind: 'issue', ref: '#7', status: 'read', chars: expect.any(Number) });
    expect(Number.isNaN(Date.parse(stored.updated_at))).toBe(false);
    expect(stored.cost_usd).toBeGreaterThan(0);
    expect(intentCalls()).toHaveLength(1);

    // The head moves: stale, still without a model call.
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'ffffffff' }).where(eq(t.pullRequests.id, pr.id));
    const stale = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/intent` })).json();
    expect(stale.stale).toBe(true);
    expect(intentCalls()).toHaveLength(1);

    // POST recomputes now, bypassing the cache.
    const posted = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    expect(posted.statusCode).toBe(200);
    expect(posted.json()).toMatchObject({ pr_id: pr.id, stale: false, head_sha: 'ffffffff' });
    expect(intentCalls()).toHaveLength(2);
    const again = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });
    expect(again.statusCode).toBe(200);
    expect(intentCalls()).toHaveLength(3);

    // Ids.
    expect((await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/intent` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/pulls/${randomUUID()}/intent` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/intent' })).statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: '/pulls/not-a-uuid/intent' })).statusCode).toBe(422);

    await app.close();
  });

  it('AC7: POST /pulls/:id/intent without a key is 409 intent_model_not_configured', async () => {
    const { app } = await makeApp(pg.handle.db, { withIntentModel: false });
    const { pr } = await setupPr(pg.handle.db, workspaceId);

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });

    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('intent_model_not_configured');
    await app.close();
  });

  it('AC7: POST /pulls/:id/intent when the model fails is 502 intent_failed, without source text', async () => {
    const failing = new MockLLMProvider('openai', { structuredBySchema: { Review: REVIEW_FIXTURE } });
    failing.completeStructured = async () => {
      throw new Error('boom: Closes #7 specs/x/plan.md');
    };
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        git: new MockGitClient({ diff: DIFF }),
        gitRefReader: new MockGitRefReader(),
        closingIssues: new MockClosingIssueReader([]),
        llm: { openrouter: failing },
      },
    });
    const { pr } = await setupPr(pg.handle.db, workspaceId);

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/intent` });

    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('intent_failed');
    expect(res.payload).not.toContain('Closes #7');
    await app.close();
  });

  it('AC9: the model chosen in Settings runs the step', async () => {
    const { app, intentLlm, intentCallsOn, reviewLlm } = await makeApp(pg.handle.db);
    const { pr } = await setupPr(pg.handle.db, workspaceId);
    const put = await app.inject({
      method: 'PUT',
      url: '/settings',
      payload: { feature_models: { review_intent: { provider: 'openai', model: 'gpt-x' } } },
    });
    expect(put.statusCode).toBe(200);

    const agentId = await newAgent(app, 'ModelAgent');
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    expect(intentCallsOn(intentLlm)).toHaveLength(0);
    const onOpenai = intentCallsOn(reviewLlm);
    expect(onOpenai).toHaveLength(1);
    expect((onOpenai[0]!.req as { model: string }).model).toBe('gpt-x');
    const [row] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(row).toMatchObject({ provider: 'openai', model: 'gpt-x' });

    await app.close();
  });
});
