import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq, count } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockLLMProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[eval-runs-routes] Docker not available — skipping integration tests.');

const DIFF = `diff --git a/src/config.ts b/src/config.ts
--- a/src/config.ts
+++ b/src/config.ts
@@ -10,3 +10,4 @@
   port: 3000,
+  stripeKey: "sk_live_xxx",
   redisUrl: x,
`;
const REVIEW = {
  verdict: 'comment',
  summary: 's',
  score: 50,
  findings: [
    {
      id: 'f1',
      severity: 'CRITICAL',
      category: 'security',
      title: 'Hardcoded key',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.9,
    },
  ],
};

/** The mock provider, optionally held back until `release()`. */
class SlowMock extends MockLLMProvider {
  held?: Promise<void>;
  async completeStructured<T>(req: Parameters<MockLLMProvider['completeStructured']>[0]) {
    if (this.held) await this.held;
    return super.completeStructured<T>(req as never) as never;
  }
}

d('/eval-runs routes', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let llm: SlowMock;
  let n = 0;

  const db = () => pg.handle.db;
  const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

  const newAgent = async (over: Partial<typeof t.agents.$inferInsert> = {}) => {
    const [a] = await db()
      .insert(t.agents)
      .values({ workspaceId, name: `eval-agent-${++n}`, provider: 'openai', model: 'm', systemPrompt: 'p', ...over })
      .returning();
    return a!.id;
  };
  const addCase = async (agentId: string, name: string) =>
    app.inject({
      method: 'POST',
      url: '/eval-cases',
      payload: {
        owner_kind: 'agent',
        owner_id: agentId,
        name,
        input_diff: DIFF,
        pr_meta: { title: 'T', description: null },
        expectations: [{ kind: 'must_find', file: 'src/config.ts', start_line: 11, end_line: 11 }],
      },
    });
  const runStatus = async (id: string) => (await db().select().from(t.evalRuns).where(eq(t.evalRuns.id, id)))[0]!;
  const rowCounts = async () => ({
    agentRuns: (await db().select({ c: count() }).from(t.agentRuns))[0]!.c,
    reviews: (await db().select({ c: count() }).from(t.reviews))[0]!.c,
    findings: (await db().select({ c: count() }).from(t.findings))[0]!.c,
  });

  beforeAll(async () => {
    pg = await startPg();
    workspaceId = (await seed(db())).workspaceId;
    llm = new SlowMock('openai', { structured: REVIEW });
    app = await buildApp({
      config: config(),
      db: db(),
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), llm: { openai: llm } },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('AC-27 / AC-31: 202 with the running run; a finished run adds no agent_runs, reviews or findings', async () => {
    const agentId = await newAgent();
    await addCase(agentId, 'case one');
    await addCase(agentId, 'case two');
    const before = await rowCounts();

    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs`, payload: { trials: 2 } });
    expect(res.statusCode).toBe(202);
    const run = res.json();
    expect(run).toMatchObject({
      status: 'running',
      scope: 'full',
      owner_kind: 'agent',
      owner_id: agentId,
      trials: 2,
      agent_version: 1,
      provider: 'openai',
      model: 'm',
      dataset_version: 2,
      case_trials_total: 4,
      recall: null,
      cost_usd: null,
    });

    await vi.waitFor(async () => expect((await runStatus(run.id)).status).toBe('done'), { timeout: 10_000 });
    const done = await runStatus(run.id);
    expect(done).toMatchObject({ caseTrialsCompleted: 4, recall: 1, precision: 1, casesPassed: 2 });
    const results = await db().select().from(t.evalCaseResults).where(eq(t.evalCaseResults.runId, run.id));
    expect(results).toHaveLength(4);
    expect(await rowCounts()).toEqual(before);
  });

  it('AC-32: trials outside 1-3 -> 422; a start without a body works (default 1 trial)', async () => {
    const agentId = await newAgent();
    await addCase(agentId, 'only case');
    const bad = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs`, payload: { trials: 4 } });
    expect(bad.statusCode).toBe(422);
    expect((await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs`, payload: { trials: 0 } })).statusCode).toBe(422);

    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ trials: 1, case_trials_total: 1 });
    await vi.waitFor(async () => expect((await runStatus(res.json().id)).status).toBe('done'), { timeout: 10_000 });
  });

  it('no cases -> 422 no_cases; unknown agent -> 404', async () => {
    const agentId = await newAgent();
    const none = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(none.statusCode).toBe(422);
    expect(none.json().error.code).toBe('no_cases');
    const missing = await app.inject({ method: 'POST', url: '/agents/00000000-0000-4000-8000-000000000000/eval-runs' });
    expect(missing.statusCode).toBe(404);
  });

  it('a second start while the first waits -> 409; cancel -> 200 cancelled, again -> 409', async () => {
    const agentId = await newAgent();
    await addCase(agentId, 'slow case');
    let release!: () => void;
    llm.held = new Promise<void>((r) => (release = r));
    try {
      const first = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
      expect(first.statusCode).toBe(202);
      const second = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
      expect(second.statusCode).toBe(409);
      expect(second.json().error.code).toBe('eval_run_in_progress');

      const cancel = await app.inject({ method: 'POST', url: `/eval-runs/${first.json().id}/cancel` });
      expect(cancel.statusCode).toBe(200);
      expect(cancel.json()).toMatchObject({ status: 'cancelled', recall: null, precision: null });
      const again = await app.inject({ method: 'POST', url: `/eval-runs/${first.json().id}/cancel` });
      expect(again.statusCode).toBe(409);
      expect(again.json().error.code).toBe('eval_run_not_running');
    } finally {
      llm.held = undefined;
      release();
    }
  });

  it('all-agents: 202 with started and skipped', async () => {
    const ready = await newAgent();
    await addCase(ready, 'ready case');
    const off = await newAgent({ enabled: false });
    const res = await app.inject({ method: 'POST', url: '/eval-runs/all-agents' });
    expect(res.statusCode).toBe(202);
    const out = res.json();
    expect(out.started.map((r: { owner_id: string }) => r.owner_id)).toContain(ready);
    expect(out.skipped).toContainEqual({ agent_id: off, name: expect.any(String), reason: 'disabled' });
    expect(out.skipped.every((s: { reason: string }) => typeof s.reason === 'string')).toBe(true);
    await vi.waitFor(async () => expect((await runStatus(out.started[0].id)).status).not.toBe('running'), { timeout: 10_000 });
  });

  it('AC-39: at boot a running run becomes failed with "Interrupted by server restart"', async () => {
    const agentId = await newAgent();
    const [stale] = await db()
      .insert(t.evalRuns)
      .values({
        workspaceId,
        agentId,
        ownerName: 'stale',
        scope: 'full',
        status: 'running',
        trials: 1,
        agentVersion: 1,
        provider: 'openai',
        model: 'm',
        strategy: 'single-pass',
        systemPrompt: 'p',
        datasetVersion: 0,
        casesSnapshot: [],
        caseTrialsTotal: 1,
      })
      .returning();

    const second = await buildApp({
      config: config(),
      db: db(),
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), llm: { openai: llm } },
    });
    try {
      const row = await runStatus(stale!.id);
      expect(row.status).toBe('failed');
      expect(row.error).toBe('Interrupted by server restart');
      expect(row.finishedAt).not.toBeNull();
    } finally {
      await second.close();
    }
  });
});
