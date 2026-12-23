import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { LLMProvider, MultiAgentRun, MultiAgentRunSummary } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

/** Reading multi-agent runs from stored rows. Every model throws: a read must never need one. */
const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const broken: LLMProvider = {
  id: 'openai',
  completeStructured: async () => {
    throw new Error('a read called a model');
  },
  complete: async () => {
    throw new Error('a read called a model');
  },
  embed: async () => {
    throw new Error('a read called a model');
  },
  listModels: async () => {
    throw new Error('a read called a model');
  },
};

interface FindingSeed {
  title?: string;
  severity?: 'CRITICAL' | 'WARNING' | 'SUGGESTION';
  file?: string;
  line?: number;
  dismissed?: boolean;
  rationale?: string;
  suggestion?: string;
  confidence?: number;
}

interface RunSeed {
  name: string;
  status?: string;
  durationMs?: number | null;
  costUsd?: number | null;
  score?: number;
  /** Null: no review; else the findings of its review. */
  findings?: FindingSeed[] | null;
}

d('multi-agent reads (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        llm: { openai: broken, openrouter: broken, anthropic: broken },
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newRepo() {
    const name = `multi-read-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    return repo!;
  }

  async function newPr(repoId: string, number = 1) {
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId,
        number,
        title: 'T',
        author: 'a',
        branch: 'b',
        base: 'main',
        headSha: 'sha-1',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    return pr!;
  }

  async function newAgent(name: string) {
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 's' })
      .returning();
    return agent!;
  }

  /** A stored run: the agent runs are one millisecond apart, as the start writes them. */
  async function storeRun(prId: string, runs: RunSeed[], at = new Date()) {
    const [parent] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId, prId, headSha: 'sha-1', ranAt: at })
      .returning();
    const stored = [];
    for (const [index, seeded] of runs.entries()) {
      const agent = await newAgent(seeded.name);
      const status = seeded.status ?? 'done';
      const [run] = await pg.handle.db
        .insert(t.agentRuns)
        .values({
          workspaceId,
          prId,
          multiAgentRunId: parent!.id,
          agentId: agent.id,
          agentName: seeded.name,
          provider: 'openai',
          model: 'gpt-4.1',
          status,
          durationMs: seeded.durationMs === undefined ? 1000 : seeded.durationMs,
          costUsd: seeded.costUsd === undefined ? 0.01 : seeded.costUsd,
          score: seeded.score ?? null,
          ranAt: new Date(at.getTime() + index),
        })
        .returning();
      let reviewId: string | null = null;
      let findings: (typeof t.findings.$inferSelect)[] = [];
      if (seeded.findings !== null && status === 'done') {
        const [review] = await pg.handle.db
          .insert(t.reviews)
          .values({
            workspaceId,
            prId,
            agentId: agent.id,
            runId: run!.id,
            kind: 'review',
            verdict: 'comment',
            summary: `summary of ${seeded.name}`,
          })
          .returning();
        reviewId = review!.id;
        const values = (seeded.findings ?? []).map((f) => ({
          reviewId: review!.id,
          file: f.file ?? 'src/a.ts',
          startLine: f.line ?? 10,
          endLine: f.line ?? 10,
          severity: f.severity ?? 'WARNING',
          category: 'bug',
          title: f.title ?? 'Missing Retry-After header',
          rationale: f.rationale ?? `why ${seeded.name}`,
          suggestion: f.suggestion ?? null,
          confidence: f.confidence ?? 0.8,
          dismissedAt: f.dismissed ? new Date() : null,
        }));
        if (values.length > 0) findings = await pg.handle.db.insert(t.findings).values(values).returning();
      }
      stored.push({ agent, run: run!, reviewId, findings });
    }
    return { id: parent!.id, runs: stored };
  }

  async function read(id: string): Promise<MultiAgentRun> {
    const res = await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` });
    expect(res.statusCode).toBe(200);
    return res.json();
  }

  const list = (repoId: string, query = '') =>
    app.inject({ method: 'GET', url: `/repos/${repoId}/multi-agent-runs${query}` });

  it('returns columns in the order of the start with their own findings', async () => {
    const pr = await newPr((await newRepo()).id, 7);
    const stored = await storeRun(pr.id, [
      {
        name: 'Zed',
        durationMs: 2000,
        costUsd: 0.06,
        findings: [
          { severity: 'SUGGESTION', title: 'Rename the flag', file: 'src/b.ts' },
          { severity: 'CRITICAL', title: 'Missing Retry-After header', line: 20 },
          { severity: 'WARNING', title: 'Retry-After header omitted on 429' },
        ],
      },
      { name: 'Amy', durationMs: 4000, costUsd: 0.05, findings: [] },
      { name: 'Bob', status: 'failed', durationMs: null, costUsd: null },
    ]);
    const second = stored.runs[0]!.findings[2]!;
    await pg.handle.db.insert(t.memory).values({
      workspaceId,
      repoId: pr.repoId,
      scope: 'repo',
      kind: 'learning',
      content: 'c',
      sources: [{ finding_id: second.id }],
    });
    await pg.handle.db.update(t.agents).set({ name: 'Renamed' }).where(eq(t.agents.id, stored.runs[0]!.agent.id));

    const run = await read(stored.id);

    expect(run).toMatchObject({
      id: stored.id,
      pr_id: pr.id,
      pr_number: 7,
      agent_count: 3,
      status: 'finished',
      head_sha: 'sha-1',
      head_changed: false,
      total_duration_ms: 4000,
      cost_complete: false,
    });
    expect(run.total_cost_usd).toBeCloseTo(0.11);
    expect(run.columns.map((c) => c.agent_name)).toEqual(['Zed', 'Amy', 'Bob']);
    const [zed, amy, bob] = run.columns;
    expect(zed).toMatchObject({ status: 'done', phase: null, verdict: 'comment', summary: 'summary of Zed' });
    expect(zed!.findings!.map((f) => [f.severity, f.learned])).toEqual([
      ['CRITICAL', false],
      ['WARNING', true],
      ['SUGGESTION', false],
    ]);
    expect(zed!.findings![0]).toMatchObject({ rationale: 'why Zed', start_line: 20, review_id: stored.runs[0]!.reviewId });
    expect(amy!.findings).toEqual([]);
    expect(bob).toMatchObject({ status: 'failed', findings: null, verdict: null, cost_usd: null });
    expect(run.locations).toHaveLength(3);
    for (const location of run.locations) {
      expect(location.takes.map((take) => take.state)).toEqual(['flagged', 'did_not_flag', 'no_result']);
    }

    await pg.handle.db.update(t.pullRequests).set({ headSha: 'sha-2' }).where(eq(t.pullRequests.id, pr.id));
    expect(await read(stored.id)).toMatchObject({ head_sha: 'sha-1', head_changed: true });
  });

  it('returns the complete results of the done agents while another is running', async () => {
    const pr = await newPr((await newRepo()).id);
    const stored = await storeRun(pr.id, [
      { name: 'One', score: 71, costUsd: 0.03, findings: [{ title: 'First problem' }] },
      { name: 'Two', status: 'running', durationMs: null, costUsd: null },
      { name: 'Three', score: 42, costUsd: 0.07, findings: [{ title: 'Third problem', line: 30 }] },
    ]);

    const run = await read(stored.id);

    expect(run.status).toBe('running');
    const [one, two, three] = run.columns;
    expect(two!.status).toBe('running');
    expect(one).toMatchObject({ status: 'done', score: 71, cost_usd: 0.03 });
    expect(one!.findings!.map((f) => f.title)).toEqual(['First problem']);
    expect(three).toMatchObject({ status: 'done', score: 42, cost_usd: 0.07 });
    expect(three!.findings!.map((f) => f.title)).toEqual(['Third problem']);
  });

  it('returns both findings of a group as stored, each with its agent', async () => {
    const pr = await newPr((await newRepo()).id);
    const first = {
      severity: 'CRITICAL' as const,
      title: 'Missing Retry-After header',
      rationale: 'Clients cannot tell when to retry.',
      suggestion: 'Set Retry-After.',
      confidence: 0.9,
    };
    const second = {
      severity: 'SUGGESTION' as const,
      title: 'Retry-After header omitted on 429',
      rationale: 'A header would help callers.',
      suggestion: 'Add the header to the 429 answer.',
      confidence: 0.6,
    };
    const stored = await storeRun(pr.id, [
      { name: 'One', findings: [first] },
      { name: 'Two', findings: [second] },
    ]);
    const ids = stored.runs.map((r) => r.findings[0]!.id);

    const run = await read(stored.id);

    expect(run.locations).toHaveLength(1);
    expect(run.locations[0]!.groups).toEqual([{ finding_ids: ids }]);
    const lines = { start_line: 10, end_line: 10 };
    expect(run.columns.map((c) => c.agent_name)).toEqual(['One', 'Two']);
    expect(run.columns[0]!.findings).toEqual([expect.objectContaining({ id: ids[0], ...first, ...lines })]);
    expect(run.columns[1]!.findings).toEqual([expect.objectContaining({ id: ids[1], ...second, ...lines })]);
    expect(run.locations[0]!.takes.map((take) => [take.agent_name, take.severity, take.finding_ids])).toEqual([
      ['One', 'CRITICAL', [ids[0]]],
      ['Two', 'SUGGESTION', [ids[1]]],
    ]);
  });

  it('accepts one finding of a group and leaves the other undecided', async () => {
    const pr = await newPr((await newRepo()).id);
    const stored = await storeRun(pr.id, [
      { name: 'One', findings: [{}] },
      { name: 'Two', findings: [{}] },
    ]);
    const ids = stored.runs.map((r) => r.findings[0]!.id);
    expect((await read(stored.id)).locations[0]!.groups).toEqual([{ finding_ids: ids }]);

    const res = await app.inject({ method: 'POST', url: `/findings/${ids[0]}/accept` });
    expect(res.statusCode).toBe(200);

    const [accepted, other] = (await read(stored.id)).columns.map((c) => c.findings![0]!);
    expect(accepted!.accepted_at).not.toBeNull();
    expect(other).toMatchObject({ id: ids[1], accepted_at: null, dismissed_at: null });
  });

  it('gives no result for a failed, a stopped and a deleted-review agent', async () => {
    const pr = await newPr((await newRepo()).id);
    const stored = await storeRun(pr.id, [
      { name: 'One', findings: [{}] },
      { name: 'Two', status: 'failed' },
      { name: 'Three', status: 'cancelled' },
      { name: 'Four', findings: [{}] },
      { name: 'Five', status: 'running', durationMs: null, costUsd: null },
    ]);
    await pg.handle.db.delete(t.reviews).where(eq(t.reviews.id, stored.runs[3]!.reviewId!));

    const run = await read(stored.id);

    expect(run).toMatchObject({ status: 'running', total_duration_ms: null });
    expect(run.columns[3]).toMatchObject({ status: 'done', findings: null });
    // Running in the database but unknown to this process: it is just ending.
    expect(run.columns[4]).toMatchObject({ status: 'running', phase: 'reviewing' });
    expect(run.columns[0]!.findings).toHaveLength(1);
    expect(run.locations[0]!.takes.map((take) => take.state)).toEqual([
      'flagged',
      'no_result',
      'no_result',
      'no_result',
      'running',
    ]);
    expect(run.locations[0]!.is_conflict).toBe(false);
  });

  it('keeps a dismissed finding in its conflict', async () => {
    const pr = await newPr((await newRepo()).id);
    const stored = await storeRun(pr.id, [
      { name: 'One', findings: [{ dismissed: true }] },
      { name: 'Two', findings: [] },
    ]);

    const run = await read(stored.id);

    expect(run.columns[0]!.findings![0]!.dismissed_at).not.toBeNull();
    expect(run.locations[0]).toMatchObject({ is_conflict: true });
    expect(run.locations[0]!.takes[0]).toMatchObject({ state: 'flagged', severity: 'WARNING' });
  });

  it('leaves a deleted run out and keeps the stored name of a deleted agent', async () => {
    const repo = await newRepo();
    const pr = await newPr(repo.id);
    const stored = await storeRun(pr.id, [
      { name: 'One', costUsd: 0.01, findings: [{}] },
      { name: 'Two', costUsd: 0.02, findings: [{}] },
      { name: 'Three', costUsd: 0.04, findings: [{}] },
    ]);
    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, stored.runs[1]!.agent.id));
    expect((await app.inject({ method: 'DELETE', url: `/runs/${stored.runs[2]!.run.id}` })).statusCode).toBe(200);

    const run = await read(stored.id);

    expect(run.columns.map((c) => [c.agent_name, c.agent_id === null])).toEqual([
      ['One', false],
      ['Two', true],
    ]);
    expect(run.locations[0]!.takes).toHaveLength(2);
    expect(run.total_cost_usd).toBeCloseTo(0.03);
    const runs = (await app.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();
    expect(runs.map((r: { agent_name: string }) => r.agent_name).sort()).toEqual(['One', 'Two']);

    for (const { run: agentRun } of stored.runs.slice(0, 2)) {
      await app.inject({ method: 'DELETE', url: `/runs/${agentRun.id}` });
    }
    expect(await read(stored.id)).toMatchObject({
      status: 'finished',
      agent_count: 0,
      columns: [],
      locations: [],
    });
    expect((await list(repo.id)).json()).toEqual([]);
  });

  it('answers 404 for an unknown run and for a run of another workspace', async () => {
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const pr = await newPr((await newRepo()).id);
    const [foreign] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId: other!.id, prId: pr.id, headSha: 'sha-1' })
      .returning();

    for (const id of [randomUUID(), foreign!.id]) {
      const res = await app.inject({ method: 'GET', url: `/multi-agent-runs/${id}` });
      expect(res.statusCode).toBe(404);
    }
  });

  it('lists the 10 newest runs of the repository, of one PR on request', async () => {
    const repo = await newRepo();
    const first = await newPr(repo.id, 1);
    const second = await newPr(repo.id, 2);
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const pr = i % 2 === 0 ? first : second;
      const agents = i === 11 ? [{ name: 'A' }, { name: 'B', durationMs: 3000 }, { name: 'C' }] : [{ name: 'A' }];
      ids.push((await storeRun(pr.id, agents, new Date(Date.UTC(2026, 0, 1, 0, i)))).id);
    }

    const all: MultiAgentRunSummary[] = (await list(repo.id)).json();
    expect(all.map((r) => r.id)).toEqual(ids.slice(2).reverse());
    expect(all[0]).toMatchObject({
      pr_id: second.id,
      pr_number: 2,
      agent_count: 3,
      status: 'finished',
      total_duration_ms: 3000,
      cost_complete: true,
    });
    expect(all[0]!.total_cost_usd).toBeCloseTo(0.03);

    const ofFirst: MultiAgentRunSummary[] = (await list(repo.id, `?pr_id=${first.id}`)).json();
    expect(ofFirst.map((r) => r.id)).toEqual(ids.filter((_, i) => i % 2 === 0).reverse());

    const elsewhere = await newRepo();
    expect((await list(elsewhere.id, `?pr_id=${first.id}`)).json()).toEqual([]);
    expect((await list(randomUUID())).statusCode).toBe(404);
    expect((await list(repo.id, '?pr_id=nope')).statusCode).toBe(422);
  });

  it('answers a run of 8 agents with 50 findings each within 1 s', async () => {
    const pr = await newPr((await newRepo()).id);
    const stored = await storeRun(
      pr.id,
      Array.from({ length: 8 }, (_, agent) => ({
        name: `Agent ${agent}`,
        findings: Array.from({ length: 50 }, (__, i) => ({
          line: i * 3 + 1,
          title: `Problem number ${i} in the handler`,
        })),
      })),
    );

    const started = performance.now();
    const run = await read(stored.id);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(run.locations).toHaveLength(50);
  });
});
