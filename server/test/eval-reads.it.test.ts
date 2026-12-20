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
if (!hasDocker) console.warn('[eval-reads] Docker not available — skipping integration tests.');

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,
`;
const EXP = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'must_find' as const,
  file: 'src/config.ts',
  start_line: 11,
  end_line: 11,
  severity: 'CRITICAL' as const,
  category: 'security' as const,
  title: 'key',
};

d('eval read routes', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let agentId: string;
  let agentId2: string;
  let clock = Date.parse('2026-02-01T00:00:00Z');

  const db = () => pg.handle.db;
  const get = async (url: string) => app.inject({ method: 'GET', url });

  const mkRun = async (
    owner: string,
    over: Partial<typeof t.evalRuns.$inferInsert> = {},
    snapshot: (typeof t.evalRuns.$inferInsert)['casesSnapshot'] = [],
  ) => {
    const [row] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId: owner,
        ownerName: 'Agent',
        scope: 'full',
        status: 'done',
        startedAt: new Date((clock += 60_000)),
        finishedAt: new Date(clock + 1000),
        trials: 1,
        agentVersion: 1,
        provider: 'openrouter',
        model: 'm',
        strategy: 'single-pass',
        systemPrompt: 'the prompt',
        datasetVersion: 1,
        casesSnapshot: snapshot,
        caseTrialsTotal: snapshot.length,
        caseTrialsCompleted: snapshot.length,
        casesTotal: snapshot.length,
        recall: 1,
        precision: 1,
        groundingPassRate: 1,
        ...over,
      })
      .returning();
    return row!;
  };
  const mkResult = async (runId: string, caseId: string, over: Partial<typeof t.evalCaseResults.$inferInsert> = {}) =>
    db().insert(t.evalCaseResults).values({
      runId,
      caseId,
      caseRevision: 1,
      trial: 1,
      status: 'passed',
      grounded: [],
      dropped: [],
      foundExpectationIds: [EXP.id],
      returned: 1,
      mustFindTotal: 1,
      mustFindFound: 1,
      tp: 1,
      violations: 0,
      unlabelled: 0,
      durationMs: 5,
      costUsd: 0.01,
      ...over,
    });
  const mkCase = async (owner: string, name: string) => {
    const [c] = await db()
      .insert(t.evalCases)
      .values({
        workspaceId,
        agentId: owner,
        name,
        inputDiff: DIFF,
        prMeta: { title: 'T', description: null },
        expectations: [EXP],
        sourceKind: 'manual',
      })
      .returning();
    return c!;
  };

  beforeAll(async () => {
    pg = await startPg();
    const s = await seed(db());
    workspaceId = s.workspaceId;
    const [a] = await db().select().from(t.agents).where(eq(t.agents.workspaceId, workspaceId)).limit(1);
    agentId = a!.id;
    const [a2] = await db()
      .insert(t.agents)
      .values({ ...a!, id: undefined as never, name: 'second agent' })
      .returning();
    agentId2 = a2!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('AC-42 / AC-67: list and dashboard hold full runs only; every item has the fields', async () => {
    const full = await mkRun(agentId2, { status: 'failed', error: 'boom' });
    await mkRun(agentId2, { scope: 'single_case', caseId: '00000000-0000-4000-8000-000000000001' });

    const list = (await get(`/eval-runs?owner_kind=agent&owner_id=${agentId2}`)).json();
    expect(list.map((r: { id: string }) => r.id)).toEqual([full.id]);
    expect(list[0]).toMatchObject({
      id: full.id,
      owner_kind: 'agent',
      owner_id: agentId2,
      scope: 'full',
      status: 'failed',
      error: 'boom',
      started_at: expect.any(String),
      trials: 1,
      model: 'm',
      dataset_version: 1,
    });
    expect(list[0]).not.toHaveProperty('system_prompt');
    expect(list[0]).not.toHaveProperty('results');

    const dash = (await get('/eval/dashboard')).json();
    expect(dash.recent_runs.filter((r: { owner_id: string }) => r.owner_id === agentId2)).toHaveLength(1);
    const row = dash.agents.find((a: { id: string }) => a.id === agentId2);
    expect(row).toMatchObject({ name: 'second agent', cases_total: 0, last_run: null, spark: [] });
  });

  it('AC-63: 25 runs -> 20 recent, newest first; spark holds the last 10 done runs, oldest first', async () => {
    for (let i = 0; i < 25; i++) await mkRun(agentId, { recall: i / 100 });
    const dash = (await get('/eval/dashboard')).json();
    expect(dash.recent_runs).toHaveLength(20);
    const times = dash.recent_runs.map((r: { started_at: string }) => Date.parse(r.started_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const row = dash.agents.find((a: { id: string }) => a.id === agentId);
    expect(row.spark).toHaveLength(10);
    expect(row.spark[9].recall).toBeCloseTo(0.24);
    expect(row.spark[0].recall).toBeCloseTo(0.15);
    expect(row.last_run.recall).toBeCloseTo(0.24);
  });

  it('since filter keeps only newer runs', async () => {
    const owner = (await mkCase(agentId2, 'x')).agentId!;
    const older = await mkRun(owner);
    const newer = await mkRun(owner);
    const since = new Date(newer.startedAt.getTime() - 1000).toISOString();
    const list = (await get(`/eval-runs?owner_kind=agent&owner_id=${owner}&since=${since}`)).json();
    expect(list.map((r: { id: string }) => r.id)).toEqual([newer.id]);
    expect(older.id).not.toBe(newer.id);
  });

  it('AC-23 / AC-26: a deleted case stays in the run by name; a single-case run updates last_result', async () => {
    const c = await mkCase(agentId2, 'gone-case');
    const keep = await mkCase(agentId2, 'kept-case');
    const snapshot = [c, keep].map((x) => ({
      id: x.id,
      revision: 1,
      name: x.name,
      input_diff: DIFF,
      pr_meta: x.prMeta,
      expectations: [EXP],
    }));
    const run = await mkRun(agentId2, {}, snapshot);
    await mkResult(run.id, c.id);
    await mkResult(run.id, keep.id, { status: 'failed', foundExpectationIds: [], mustFindFound: 0, tp: 0 });
    await db().delete(t.evalCases).where(eq(t.evalCases.id, c.id));

    const one = (await get(`/eval-runs/${run.id}`)).json();
    expect(one.system_prompt).toBe('the prompt');
    const names = one.results.map((r: { case_name: string }) => r.case_name);
    expect(names).toEqual(['gone-case', 'kept-case']);
    expect(one.results[0]).toMatchObject({ case_id: c.id, status: 'passed', expectations: [EXP] });

    const cases = (await get(`/eval-cases?owner_kind=agent&owner_id=${agentId2}`)).json().cases;
    expect(cases.find((x: { id: string }) => x.id === keep.id).last_result.status).toBe('failed');

    const single = await mkRun(agentId2, { scope: 'single_case', caseId: keep.id }, snapshot.slice(1));
    await mkResult(single.id, keep.id);
    const after = (await get(`/eval-cases?owner_kind=agent&owner_id=${agentId2}`)).json().cases;
    expect(after.find((x: { id: string }) => x.id === keep.id).last_result.status).toBe('passed');
  });

  it('last_result comes only from the newest finished run (all its trials); a running run is ignored', async () => {
    const c = await mkCase(agentId2, 'last-case');
    const old = await mkRun(agentId2, { trials: 2 });
    await mkResult(old.id, c.id, { trial: 1, status: 'failed', foundExpectationIds: [], mustFindFound: 0, tp: 0 });
    await mkResult(old.id, c.id, { trial: 2, status: 'failed', foundExpectationIds: [], mustFindFound: 0, tp: 0 });
    const newer = await mkRun(agentId2, { trials: 2 });
    await mkResult(newer.id, c.id, { trial: 1, status: 'passed' });
    await mkResult(newer.id, c.id, { trial: 2, status: 'passed' });
    const running = await mkRun(agentId2, { status: 'running', finishedAt: null });
    await mkResult(running.id, c.id, { trial: 1, status: 'failed', foundExpectationIds: [], mustFindFound: 0, tp: 0 });

    const cases = (await get(`/eval-cases?owner_kind=agent&owner_id=${agentId2}`)).json().cases;
    const last = cases.find((x: { id: string }) => x.id === c.id).last_result;
    expect(last.status).toBe('passed');
    // duration and cost are summed over the trials of the chosen run: 2 trials x (5 ms, 0.01)
    expect(last.duration_ms).toBe(10);
    expect(last.cost_usd).toBeCloseTo(0.02);
  });

  it('compare: two done runs of one agent; a failed run -> 422; unknown -> 404', async () => {
    const c = await mkCase(agentId2, 'cmp-case');
    const snap = [{ id: c.id, revision: 1, name: c.name, input_diff: DIFF, pr_meta: c.prMeta, expectations: [EXP] }];
    const a = await mkRun(agentId2, { systemPrompt: 'old prompt' }, snap);
    const b = await mkRun(agentId2, { systemPrompt: 'new prompt' }, snap);
    await mkResult(a.id, c.id);
    await mkResult(b.id, c.id, { status: 'failed', foundExpectationIds: [], mustFindFound: 0, tp: 0 });
    const ok = await get(`/eval-runs/compare?a=${b.id}&b=${a.id}`);
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.older.id).toBe(a.id);
    // The Compare modal diffs these two prompts; without them it always says "unchanged".
    expect(body.older.system_prompt).toBe('old prompt');
    expect(body.newer.system_prompt).toBe('new prompt');
    expect(body.older).not.toHaveProperty('results');
    expect(body.shared.cases).toBe(1);
    expect(body.changed_cases).toEqual([{ case_id: c.id, name: c.name, older: 'passed', newer: 'failed' }]);

    const failed = await mkRun(agentId2, { status: 'failed' }, snap);
    expect((await get(`/eval-runs/compare?a=${a.id}&b=${failed.id}`)).statusCode).toBe(422);
    expect((await get(`/eval-runs/compare?a=${a.id}&b=00000000-0000-4000-8000-000000000009`)).statusCode).toBe(404);
  });
});
