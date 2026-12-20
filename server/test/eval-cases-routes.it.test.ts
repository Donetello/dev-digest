import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[eval-cases-routes] Docker not available — skipping integration tests.');

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,
`;
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const exp = (start = 11, end = 11, extra = {}) => ({
  kind: 'must_find',
  file: 'src/config.ts',
  start_line: start,
  end_line: end,
  ...extra,
});

d('/eval-cases routes', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let git: MockGitClient;
  let workspaceId: string;
  let agentId: string;
  let repoId: string;
  let n = 0;

  const newPr = async (name = `pr-${++n}`) => {
    const db = pg.handle.db;
    const [pr] = await db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number: 100 + n,
        title: `PR ${name}`,
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'abc',
        body: 'PR body',
      })
      .returning();
    return pr!;
  };
  const newFinding = async (prId: string, decision: 'accepted' | 'dismissed' | 'none') => {
    const db = pg.handle.db;
    const [review] = await db
      .insert(t.reviews)
      .values({ workspaceId, prId, agentId, kind: 'review' })
      .returning();
    const [f] = await db
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 11,
        endLine: 11,
        severity: 'CRITICAL',
        category: 'security',
        title: 'Hardcoded key',
        rationale: 'r',
        confidence: 0.9,
        acceptedAt: decision === 'accepted' ? new Date() : null,
        dismissedAt: decision === 'dismissed' ? new Date() : null,
      })
      .returning();
    return f!.id;
  };
  const body = (name: string, extra: object = {}) => ({
    owner_kind: 'agent',
    owner_id: agentId,
    name,
    input_diff: DIFF,
    pr_meta: { title: 'T', description: null },
    expectations: [exp()],
    ...extra,
  });
  const post = (payload: object) => app.inject({ method: 'POST', url: '/eval-cases', payload });

  beforeAll(async () => {
    pg = await startPg();
    const s = await seed(pg.handle.db);
    workspaceId = s.workspaceId;
    const db = pg.handle.db;
    const [agent] = await db.select().from(t.agents).where(eq(t.agents.workspaceId, workspaceId)).limit(1);
    agentId = agent!.id;
    const [repo] = await db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'eval-it', fullName: 'acme/eval-it' })
      .returning();
    repoId = repo!.id;
    git = new MockGitClient();
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { git, github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('AC-11 / AC-14: a case saved from a finding survives deleting the PR with the same content', async () => {
    const pr = await newPr();
    const findingId = await newFinding(pr.id, 'accepted');

    const created = await post(body('from-finding', { source_finding_id: findingId }));
    expect(created.statusCode).toBe(201);
    const c = created.json();
    expect(c.source).toMatchObject({ kind: 'finding', finding_id: findingId, repo: 'acme/eval-it', available: true });
    expect(c.last_result.status).toBe('never_run');

    await pg.handle.db.delete(t.pullRequests).where(eq(t.pullRequests.id, pr.id));

    const got = (await app.inject({ method: 'GET', url: `/eval-cases/${c.id}` })).json();
    expect(got.input_diff).toBe(DIFF);
    expect(got.pr_meta).toEqual(c.pr_meta);
    expect(got.expectations).toEqual(c.expectations);
    expect(got.source.available).toBe(false);
  });

  it('draft: accepted finding gives a prefilled draft; an undecided one is 409', async () => {
    const pr = await newPr();
    const ok = await app.inject({ method: 'GET', url: `/findings/${await newFinding(pr.id, 'accepted')}/eval-case-draft` });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ repo: 'acme/eval-it', pr_title: expect.any(String), expectation: { kind: 'must_find' } });
    const undecided = await app.inject({ method: 'GET', url: `/findings/${await newFinding(pr.id, 'none')}/eval-case-draft` });
    expect(undecided.statusCode).toBe(409);
    expect(undecided.json().error.code).toBe('finding_not_decided');
  });

  it('AC-7: a PR without a clone and without pr_files -> 422 no_diff; with pr_files the stored patches are used', async () => {
    const original = git.diff.bind(git);
    git.diff = async () => {
      throw new Error('no clone');
    };
    try {
      const pr = await newPr();
      const fid = await newFinding(pr.id, 'accepted');
      const none = await app.inject({ method: 'GET', url: `/findings/${fid}/eval-case-draft` });
      expect(none.statusCode).toBe(422);
      expect(none.json().error.code).toBe('no_diff');

      await pg.handle.db
        .insert(t.prFiles)
        .values({ prId: pr.id, path: 'src/config.ts', patch: '@@ -10,3 +10,4 @@\n   port: 3000,\n+  stripeKey: "x",\n   redisUrl: x,' });
      const ok = await app.inject({ method: 'GET', url: `/findings/${fid}/eval-case-draft` });
      expect(ok.statusCode).toBe(200);
      expect(ok.json().input_diff).toContain('+++ b/src/config.ts');
    } finally {
      git.diff = original;
    }
  });

  it('AC-20: names that differ only in case -> 409 name_taken', async () => {
    expect((await post(body('stripe-key-leak'))).statusCode).toBe(201);
    const dup = await post(body('Stripe-Key-Leak'));
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.code).toBe('name_taken');
  });

  it('AC-84: a name of 0 or 81 characters -> 422, 80 is stored', async () => {
    expect((await post(body(''))).statusCode).toBe(422);
    expect((await post(body('x'.repeat(81)))).statusCode).toBe(422);
    const ok = await post(body('y'.repeat(80)));
    expect(ok.statusCode).toBe(201);
    expect(ok.json().name).toHaveLength(80);
  });

  it('NFR-2: a 1.2 MiB diff -> 413, 51 expectations -> 422', async () => {
    const huge = await post(body('huge', { input_diff: DIFF + 'x'.repeat(1_258_291) }));
    expect(huge.statusCode).toBe(413);
    const many = await post(body('many', { expectations: Array.from({ length: 51 }, () => exp()) }));
    expect(many.statusCode).toBe(422);
  });

  it('list, edit, append an expectation, delete; the dataset version follows', async () => {
    const [agent2] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: `list-agent-${++n}`, provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const owner = { owner_kind: 'agent', owner_id: agent2!.id };
    const make = (name: string) => post({ ...body(name), ...owner });

    const created = (await make('first')).json();
    const list = (await app.inject({ method: 'GET', url: `/eval-cases?owner_kind=agent&owner_id=${agent2!.id}` })).json();
    expect(list.cases.map((c: { id: string }) => c.id)).toEqual([created.id]);
    expect(list.dataset_version).toBe(1);

    const put = await app.inject({
      method: 'PUT',
      url: `/eval-cases/${created.id}`,
      payload: { name: 'first renamed', input_diff: DIFF, pr_meta: created.pr_meta, expectations: created.expectations },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json().name).toBe('first renamed');

    const appended = await app.inject({
      method: 'POST',
      url: `/eval-cases/${created.id}/expectations`,
      payload: exp(12, 12, { kind: 'must_not_flag' }),
    });
    expect(appended.statusCode).toBe(201);
    expect(appended.json().expectations).toHaveLength(2);

    const del = await app.inject({ method: 'DELETE', url: `/eval-cases/${created.id}` });
    expect(del.statusCode).toBe(204);
    const after = (await app.inject({ method: 'GET', url: `/eval-cases?owner_kind=agent&owner_id=${agent2!.id}` })).json();
    expect(after).toEqual({ cases: [], dataset_version: 4 });
  });

  it('another workspace\'s case, unknown ids and a missing owner -> 404', async () => {
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: `other-${++n}` }).returning();
    const [foreignAgent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: other!.id, name: 'foreign', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    const [foreignCase] = await pg.handle.db
      .insert(t.evalCases)
      .values({
        workspaceId: other!.id,
        agentId: foreignAgent!.id,
        name: 'foreign case',
        inputDiff: DIFF,
        prMeta: { title: 't', description: null },
        expectations: [],
        sourceKind: 'manual',
      })
      .returning();
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${foreignCase!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/eval-cases/${foreignCase!.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/eval-cases/${UNKNOWN}` })).statusCode).toBe(404);
    expect(
      (await app.inject({ method: 'GET', url: `/eval-cases?owner_kind=agent&owner_id=${foreignAgent!.id}` })).statusCode,
    ).toBe(404);
    expect((await post(body('x', { owner_id: UNKNOWN }))).statusCode).toBe(404);
  });
});
