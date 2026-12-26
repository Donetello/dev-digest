import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { AgentPerf, AgentStats, LLMProvider } from '@devdigest/shared';
import { dockerAvailable, startPg, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';

/** Stats and Agent Performance over stored rows (SPEC-06). Every model throws: a read must never need one. */
const d = (await dockerAvailable()) ? describe : describe.skip;

const refuse = async () => {
  throw new Error('a read called a model');
};
const broken = { id: 'openai', completeStructured: refuse, complete: refuse, embed: refuse, listModels: refuse } as LLMProvider;

const FROM = '2026-12-01T00:00:00.000Z';
const TO = '2026-12-10T00:00:00.000Z';
const QUERY = `from=${FROM}&to=${TO}`;

d('performance over stored runs', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let otherWorkspaceId: string;
  let prId: string;
  let first: string;
  let second: string;
  let idle: string;

  const get = (url: string) => app.inject({ method: 'GET', url });
  const performance = async (query = QUERY) => (await get(`/agents/performance?${query}`)).json<AgentPerf>();
  const stats = async (id: string, query = QUERY) => (await get(`/agents/${id}/stats?${query}`)).json<AgentStats>();

  async function addAgent(name: string, ws = workspaceId): Promise<string> {
    const [row] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws, name, description: '', provider: 'openai', model: 'm1', systemPrompt: 'x' })
      .returning({ id: t.agents.id });
    return row!.id;
  }

  /** One run with a review of `marks.length` findings; each mark is a decision or null. */
  async function addRun(
    over: Partial<typeof t.agentRuns.$inferInsert>,
    marks: ('accepted' | 'dismissed' | null)[] = [],
  ): Promise<string> {
    const db = pg.handle.db;
    const [row] = await db
      .insert(t.agentRuns)
      .values({ workspaceId, prId, provider: 'openai', model: 'm1', status: 'done', ranAt: new Date('2026-12-05T12:00:00Z'), ...over })
      .returning({ id: t.agentRuns.id });
    if (marks.length > 0) {
      const [review] = await db
        .insert(t.reviews)
        .values({ workspaceId, prId, agentId: over.agentId ?? null, runId: row!.id, kind: 'review' })
        .returning({ id: t.reviews.id });
      await db.insert(t.findings).values(
        marks.map((mark, i) => ({
          reviewId: review!.id,
          file: 'a.ts',
          startLine: i + 1,
          endLine: i + 1,
          severity: i === 0 ? 'CRITICAL' : 'WARNING',
          category: 'bug',
          title: `f${i}`,
          rationale: 'r',
          confidence: 0.9,
          acceptedAt: mark === 'accepted' ? new Date() : null,
          dismissedAt: mark === 'dismissed' ? new Date() : null,
        })),
      );
    }
    return row!.id;
  }

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    await seed(db);
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { llm: { openai: broken, anthropic: broken, openrouter: broken }, secrets: new MockSecretsProvider({}) },
    });
    const [pull] = await db.select().from(t.pullRequests).limit(1);
    prId = pull!.id;
    workspaceId = pull!.workspaceId;
    const [other] = await db.insert(t.workspaces).values({ name: 'other' }).returning({ id: t.workspaces.id });
    otherWorkspaceId = other!.id;
    // Only the rows below: the seed's own runs and agents would hide a wrong number.
    await db.delete(t.agentRuns);
    await db.delete(t.agents);
    first = await addAgent('First');
    second = await addAgent('Second');
    idle = await addAgent('Idle');

    await addRun({ agentId: first, durationMs: 2000, costUsd: 0.25, costSource: 'billed' }, ['accepted', 'dismissed', null]);
    // Several findings must not multiply the run or its cost.
    await addRun({ agentId: first, model: 'm2', durationMs: 4000, costUsd: 0.5, costSource: 'estimate' }, ['accepted', 'accepted']);
    await addRun({ agentId: first, status: 'failed', durationMs: 5 });
    await addRun({ agentId: first, status: 'running' });
    await addRun({ agentId: second, prId: null, source: 'ci', durationMs: 1000, costUsd: 0.125, findingsCount: 7 });
    await addRun({ agentId: null, agentName: 'Gone', durationMs: 1000, costUsd: 0.0625 }, ['dismissed']);
    // The edges: `from` belongs to the period, `to` does not.
    await addRun({ agentId: second, ranAt: new Date(FROM), costUsd: 1 });
    await addRun({ agentId: second, ranAt: new Date(TO), costUsd: 100 });
    await addRun({ agentId: second, ranAt: new Date('2026-11-30T23:59:59.999Z'), costUsd: 10 });
    const foreign = await addAgent('Foreign', otherWorkspaceId);
    await addRun({ workspaceId: otherWorkspaceId, agentId: foreign, costUsd: 1000 });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('adds up the ended runs of the period and only of this workspace', async () => {
    const p = await performance();
    expect(p.totals).toMatchObject({
      runs: 6,
      failed: 1,
      ci: 1,
      total_cost_usd: 1.9375,
      billed_cost_usd: 0.25,
      runs_with_cost: 5,
      runs_billed: 1,
      findings: 6,
      accepted: 3,
      dismissed: 2,
      accept_rate: 0.6,
      small_sample: true,
    });
    expect(p.previous_cost_usd).toBe(10);
    expect(p.runs_trend.reduce((a, b) => a + b, 0)).toBe(6);
    expect(p.period).toEqual({ from: FROM, to: TO });
  });

  it('has the same numbers for an agent as its Stats, for every agent', async () => {
    const p = await performance();
    for (const id of [first, second, idle]) {
      const { key: _key, agent_id: _id, agent_name: _name, ...row } = p.agents.find((a) => a.agent_id === id)!;
      expect((await stats(id)).totals).toEqual(row);
    }
  });

  it('adds the costs in the same order on both screens, to the last digit', async () => {
    const agent = await addAgent('Decimals');
    // 0.1 + 0.2 + 0.3 is not 0.3 + 0.2 + 0.1 in floating point; the rows are stored out of order.
    const day = (n: number) => new Date(`2026-10-0${n}T00:00:00Z`);
    for (const [n, costUsd] of [[3, 0.3], [1, 0.1], [2, 0.2]] as const) {
      await addRun({ agentId: agent, ranAt: day(n), costUsd });
    }
    const october = 'from=2026-10-01T00:00:00Z&to=2026-10-31T00:00:00Z';
    const row = (await performance(october)).agents.find((a) => a.agent_id === agent)!;
    expect(row.total_cost_usd).toBe(0.1 + 0.2 + 0.3);
    expect((await stats(agent, october)).totals.total_cost_usd).toBe(row.total_cost_usd);
  });

  it('splits the total by agent and by model, with the runs of a deleted agent', async () => {
    const p = await performance();
    const total = (parts: { cost_usd: number }[]) => parts.reduce((sum, x) => sum + x.cost_usd, 0);
    expect(total(p.cost_by_agent)).toBe(p.totals.total_cost_usd);
    expect(total(p.cost_by_model)).toBe(p.totals.total_cost_usd);
    expect(p.cost_by_agent.map((s) => s.label)).toEqual(['Second', 'First', 'Gone']);
    expect(p.agents.at(-1)).toMatchObject({ agent_id: null, agent_name: 'Gone', runs: 1, accept_rate: 0 });
  });

  it('chooses the most active agent by the runs of the period', async () => {
    // Second has more runs in all time and the higher cost.
    expect((await performance()).most_active).toEqual({ agent_id: first, agent_name: 'First', runs: 3, tied_with: 0 });
  });

  it('tells an agent without runs, an empty period and a workspace without any run apart', async () => {
    const p = await performance();
    expect(p.agents.find((a) => a.agent_id === idle)).toMatchObject({ runs: 0, avg_cost_usd: null, last_run_at: null });
    expect((await stats(idle)).latest_run_at).toBeNull();

    const empty = await performance('from=2020-01-01T00:00:00Z&to=2020-01-02T00:00:00Z');
    expect(empty).toMatchObject({ most_active: null, cost_by_agent: [], latest_run_at: TO });
    expect(empty.totals).toMatchObject({ runs: 0, total_cost_usd: null, accept_rate: null });
  });

  it('lists the runs and the findings of one agent', async () => {
    const s = await stats(first);
    expect(s.history.map((r) => [r.status, r.cost_usd, r.cost_source])).toEqual(
      expect.arrayContaining([
        ['done', 0.25, 'billed'],
        ['done', 0.5, 'estimate'],
        ['failed', null, null],
      ]),
    );
    expect(s.history).toHaveLength(3);
    expect(s.history[0]!.pr_number).not.toBeNull();
    expect(s.findings_by_severity).toEqual([
      { key: 'WARNING', count: 3 },
      { key: 'CRITICAL', count: 2 },
    ]);
    expect(s.findings_by_category).toEqual([{ key: 'bug', count: 5 }]);
    // A stored cost without a source predates the column.
    expect((await stats(second)).history.every((r) => r.cost_source === 'estimate')).toBe(true);
  });

  it('writes nothing: no run, review, finding, agent or trace', async () => {
    const everything = () =>
      Promise.all([t.agentRuns, t.reviews, t.findings, t.agents, t.runTraces].map((x) => pg.handle.db.select().from(x)));
    const before = await everything();
    await performance();
    await stats(first);
    expect(await everything()).toEqual(before);
  });

  it('refuses a wrong period, an unknown agent and an agent of another workspace', async () => {
    for (const query of ['', 'from=yesterday', 'from=0202-12-01T00:00:00Z', `from=${TO}&to=${FROM}`, `from=${FROM}&to=${FROM}`]) {
      expect((await get(`/agents/performance?${query}`)).statusCode, query).toBe(422);
    }
    const [foreign] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.name, 'Foreign'));
    for (const id of ['00000000-0000-4000-8000-000000000000', foreign!.id]) {
      expect((await get(`/agents/${id}/stats?${QUERY}`)).statusCode).toBe(404);
    }
  });
});
