import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { PrDetail, RepoRef, Review } from '@devdigest/shared';
import { PrBriefStarted, PrBriefState } from '@devdigest/shared';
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

/**
 * The PR brief on real Postgres with a counting model transport and a fake GitHub:
 * AC-5, AC-6, AC-9, AC-10, AC-12 to AC-14, AC-18, AC-19, AC-22, AC-39, AC-40, AC-51, NFR-1.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const OLD_HEAD = 'a1b2c3d4';
const NEW_HEAD = 'ffff0000';
const DIFF = 'diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n@@ -1 +1,2 @@\n x\n+y';
const REVIEW_FIXTURE: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };
const INTENT_FIXTURE = {
  intent: 'INTENT_FIXTURE_PHRASE: add rate limiting to the public API.',
  in_scope: ['limiter'],
  out_of_scope: [],
  confidence: 'high',
};
const ANSWER = {
  summary: 'Adds a limiter.',
  risks: [{ kind: 'security', title: 'Config', explanation: 'Touches config.', severity: 'high', files: ['src/config.ts'] }],
  review_focus: [{ path: 'src/config.ts', reason: 'The change is here.', line: null }],
};
const EMPTY_BLAST = { stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 }, downstream: [], degraded: false, reason: null };

/** The body of an OpenRouter chat completion. */
const completion = (content: unknown) =>
  new Response(
    JSON.stringify({
      id: 'gen-1',
      object: 'chat.completion',
      created: 1,
      model: 'deepseek/deepseek-v4-flash',
      choices: [{ index: 0, message: { role: 'assistant', content: JSON.stringify(content) }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1200, completion_tokens: 300, cost: 0.0012 },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

class FakeGitHub extends MockGitHubClient {
  calls = 0;
  fail = false;
  override async getPullRequest(repo: RepoRef, n: number): Promise<PrDetail> {
    this.calls += 1;
    if (this.fail) throw new Error('offline');
    return super.getPullRequest(repo, n);
  }
}

d('PR brief routes (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let fetches = 0;
  let bodies: string[] = [];
  let behavior: () => Promise<Response> = async () => completion(ANSWER);

  const llmFetch = (async (_url: unknown, init?: { body?: unknown }) => {
    fetches += 1;
    bodies.push(String(init?.body ?? ''));
    return behavior();
  }) as unknown as typeof fetch;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function reset() {
    fetches = 0;
    bodies = [];
    behavior = async () => completion(ANSWER);
  }

  async function makeApp(github: FakeGitHub) {
    const schemas = { Review: REVIEW_FIXTURE, PrIntent: INTENT_FIXTURE };
    const reviewLlm = new MockLLMProvider('openai', { structuredBySchema: schemas });
    const intentLlm = new MockLLMProvider('openai', { structuredBySchema: schemas });
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider({ OPENROUTER_API_KEY: 'sk-test', GITHUB_TOKEN: 'gh-test' }),
        github,
        git: new MockGitClient({ diff: DIFF }),
        embedder: new MockEmbedder(),
        gitRefReader: new MockGitRefReader({}),
        closingIssues: new MockClosingIssueReader([]),
        llm: { openai: reviewLlm, openrouter: intentLlm },
        llmFetch,
        blastView: { get: async () => EMPTY_BLAST },
      },
    });
    const intentCalls = () => intentLlm.calls.filter((c) => c.method === 'completeStructured');
    return { app, intentCalls };
  }

  let seq = 0;
  async function setupPr(opts: { head?: string; files?: string[] } = {}) {
    const name = `brief-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 12,
        title: 'Old title',
        author: 'dev',
        branch: 'feat',
        base: 'main',
        headSha: opts.head ?? OLD_HEAD,
        status: 'needs_review',
        body: 'Adds a limiter.',
      })
      .returning();
    for (const path of opts.files ?? ['src/config.ts']) {
      await pg.handle.db.insert(t.prFiles).values({ prId: pr!.id, path, additions: 2, deletions: 1, patch: '@@' });
    }
    return pr!;
  }

  const detailOf = (over: Partial<PrDetail> = {}): Partial<PrDetail> => ({
    title: 'New title',
    head_sha: NEW_HEAD,
    files: [
      { path: 'src/config.ts', additions: 2, deletions: 1, patch: '@@' },
      { path: 'src/new.ts', additions: 5, deletions: 0, patch: '@@' },
    ],
    commits: [{ sha: NEW_HEAD, message: 'Add limiter', author: 'dev', committed_at: '2026-12-15T08:00:00Z', committer_date: '2026-12-15T08:00:00Z' }],
    ...over,
  });

  const stateOf = async (app: FastifyInstance, prId: string) => {
    const res = await app.inject({ method: 'GET', url: `/pulls/${prId}/brief` });
    expect(res.statusCode).toBe(200);
    return PrBriefState.parse(res.json());
  };
  const post = (app: FastifyInstance, prId: string) => app.inject({ method: 'POST', url: `/pulls/${prId}/brief` });
  async function untilIdle(app: FastifyInstance, prId: string) {
    for (let i = 0; i < 400; i++) {
      const s = await stateOf(app, prId);
      if (!s.generating) return s;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error('the generation did not end');
  }

  it('AC-5, AC-39, NFR-1: opening the page twice and running a review make no brief request', async () => {
    reset();
    const github = new FakeGitHub();
    const { app } = await makeApp(github);
    const pr = await setupPr();
    await app.inject({ method: 'GET', url: `/pulls/${pr.id}` });
    await app.inject({ method: 'GET', url: `/pulls/${pr.id}` });
    const before = github.calls;
    expect(await stateOf(app, pr.id)).toEqual({ generating: false, last_failure: null, outdated_reasons: [], brief: null });
    await stateOf(app, pr.id);
    expect(github.calls).toBe(before); // GET brief never calls GitHub (AC-39)

    const agent = await app.inject({ method: 'POST', url: '/agents', payload: { name: 'BriefAgent', provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' } });
    await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { agentId: agent.json().id } });
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    expect(fetches).toBe(0);
    expect((await stateOf(app, pr.id)).brief).toBeNull();
    await app.close();
  });

  it('AC-6, AC-9, AC-12, AC-18, AC-22, AC-51: two presses make one brief from the refreshed PR, stored with its provenance', async () => {
    reset();
    const github = new FakeGitHub({ detail: detailOf() });
    const { app, intentCalls } = await makeApp(github);
    const infos: { obj: Record<string, unknown>; msg?: string }[] = [];
    const spy = vi.spyOn(app.log, 'info').mockImplementation(((obj: unknown, msg?: string) => {
      infos.push({ obj: obj as Record<string, unknown>, ...(msg !== undefined ? { msg } : {}) });
    }) as never);
    const pr = await setupPr();

    const [a, b] = await Promise.all([post(app, pr.id), post(app, pr.id)]);
    expect([a.statusCode, b.statusCode]).toEqual([202, 202]);
    expect(PrBriefStarted.parse(a.json())).toEqual({ status: 'generating' });
    const state = await untilIdle(app, pr.id);

    expect(fetches).toBe(1);
    expect(bodies[0]).toContain('src/new.ts');
    expect(bodies[0]).toContain('INTENT_FIXTURE_PHRASE');
    expect(state.last_failure).toBeNull();
    expect(state.brief).toMatchObject({
      head_sha: NEW_HEAD,
      provider: 'openrouter',
      model: 'deepseek/deepseek-v4-flash',
      tokens_in: 1200,
      tokens_out: 300,
      cost_usd: 0.0012,
      based_on: { intent: true, files: 2, findings: 0 },
      gaps: [],
    });
    expect(state.outdated_reasons).toEqual([]);

    const [row] = await pg.handle.db.select().from(t.pullRequests).where(eq(t.pullRequests.id, pr.id));
    expect(row).toMatchObject({ headSha: NEW_HEAD, title: 'New title' });
    const files = await pg.handle.db.select().from(t.prFiles).where(eq(t.prFiles.prId, pr.id));
    expect(files.map((f) => f.path).sort()).toEqual(['src/config.ts', 'src/new.ts']);
    const [intent] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(intent?.headSha).toBe(NEW_HEAD);
    expect(intentCalls()).toHaveLength(1);

    const lines = infos.filter((l) => l.msg === 'pr brief: generated');
    expect(lines).toHaveLength(1);
    expect(lines[0]!.obj).toMatchObject({ outcome: 'brief', briefRequests: 1, intent: 'derived' });
    spy.mockRestore();

    // a second generation: still one stored row, the newer one (AC-9)
    behavior = async () => completion({ ...ANSWER, summary: 'Second.' });
    await post(app, pr.id);
    const again = await untilIdle(app, pr.id);
    expect(again.brief?.summary).toBe('Second.');
    expect(await pg.handle.db.select().from(t.prBrief).where(eq(t.prBrief.prId, pr.id))).toHaveLength(1);
    await app.close();
  });

  it('AC-13: GitHub fails with stored files: the brief has the gap and keeps the stored head', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const { app } = await makeApp(github);
    const pr = await setupPr({ files: Array.from({ length: 25 }, (_, i) => `src/f${i}.ts`).concat('src/config.ts') });
    await post(app, pr.id);
    const state = await untilIdle(app, pr.id);
    expect(state.brief?.gaps).toContainEqual({ kind: 'files_not_refreshed' });
    expect(state.brief?.head_sha).toBe(OLD_HEAD);
    expect(state.brief?.based_on.files).toBe(26);
    await app.close();
  });

  it('AC-14: no files and GitHub failing: no_files, no model request', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const { app } = await makeApp(github);
    const pr = await setupPr({ files: [] });
    await post(app, pr.id);
    const state = await untilIdle(app, pr.id);
    expect(state.last_failure).toMatchObject({ reason: 'no_files' });
    expect(state.brief).toBeNull();
    expect(fetches).toBe(0);
    await app.close();
  });

  it('AC-18: an Intent of an older commit is derived again for the head commit', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const { app, intentCalls } = await makeApp(github);
    const pr = await setupPr();
    await pg.handle.db.insert(t.prIntent).values({ prId: pr.id, intent: 'OLD_INTENT_PHRASE', headSha: 'older' });
    await post(app, pr.id);
    await untilIdle(app, pr.id);
    const [intent] = await pg.handle.db.select().from(t.prIntent).where(eq(t.prIntent.prId, pr.id));
    expect(intent?.headSha).toBe(OLD_HEAD);
    expect(bodies[0]).toContain('INTENT_FIXTURE_PHRASE');
    expect(bodies[0]).not.toContain('OLD_INTENT_PHRASE');
    expect(intentCalls()).toHaveLength(1);
    await app.close();
  });

  it('AC-19: a current Intent is used without a model request for it: one request in total', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const { app, intentCalls } = await makeApp(github);
    const pr = await setupPr();
    await pg.handle.db.insert(t.prIntent).values({ prId: pr.id, intent: 'CURRENT_INTENT_PHRASE', headSha: OLD_HEAD });
    await post(app, pr.id);
    const state = await untilIdle(app, pr.id);
    expect(fetches).toBe(1);
    expect(intentCalls()).toHaveLength(0);
    expect(bodies[0]).toContain('CURRENT_INTENT_PHRASE');
    expect(state.brief?.gaps).not.toContainEqual({ kind: 'no_intent' });
    await app.close();
  });

  it('AC-10: a new app (a restart) reports not generating and the earlier brief, also while a regeneration hangs', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const first = await makeApp(github);
    const pr = await setupPr();
    await pg.handle.db.insert(t.prIntent).values({ prId: pr.id, intent: 'I', headSha: OLD_HEAD });
    await post(first.app, pr.id);
    await untilIdle(first.app, pr.id);

    let release: () => void = () => undefined;
    behavior = () => new Promise<Response>((resolve) => (release = () => resolve(completion(ANSWER))));
    await post(first.app, pr.id);
    await vi.waitFor(() => expect(fetches).toBe(2), { timeout: 5000 });
    expect((await stateOf(first.app, pr.id)).generating).toBe(true);

    const second = await makeApp(github);
    const state = await stateOf(second.app, pr.id);
    expect(state.generating).toBe(false);
    expect(state.brief?.summary).toBe(ANSWER.summary);

    release();
    await untilIdle(first.app, pr.id);
    await first.app.close();
    await second.app.close();
  });

  it('AC-40: a new head commit, a new Intent, a review after the brief: each reason; none after a regeneration', async () => {
    reset();
    const github = new FakeGitHub();
    github.fail = true;
    const { app } = await makeApp(github);
    const pr = await setupPr();
    await pg.handle.db.insert(t.prIntent).values({ prId: pr.id, intent: 'I', headSha: OLD_HEAD, updatedAt: new Date('2020-01-01') });
    await post(app, pr.id);
    expect((await untilIdle(app, pr.id)).outdated_reasons).toEqual([]);
    await new Promise((r) => setTimeout(r, 50));

    await pg.handle.db.update(t.pullRequests).set({ headSha: 'moved' }).where(eq(t.pullRequests.id, pr.id));
    expect((await stateOf(app, pr.id)).outdated_reasons).toEqual(['new_commits']);
    await pg.handle.db.update(t.pullRequests).set({ headSha: OLD_HEAD }).where(eq(t.pullRequests.id, pr.id));

    await pg.handle.db.update(t.prIntent).set({ updatedAt: new Date() }).where(eq(t.prIntent.prId, pr.id));
    expect((await stateOf(app, pr.id)).outdated_reasons).toEqual(['new_intent']);

    await pg.handle.db.insert(t.reviews).values({ workspaceId, prId: pr.id, kind: 'review', createdAt: new Date() });
    expect((await stateOf(app, pr.id)).outdated_reasons).toEqual(['new_intent', 'new_review']);

    await post(app, pr.id);
    expect((await untilIdle(app, pr.id)).outdated_reasons).toEqual([]);
    await app.close();
  });
});
