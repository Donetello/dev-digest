import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type {
  LLMProvider,
  MultiAgentRunStarted,
  StructuredRequest,
  StructuredResult,
  UnifiedDiff,
} from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import type { ContainerOverrides } from '../src/container.js';
import { MockEmbedder, MockGitClient, MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  limit: 1,\n   redisUrl: x,';
const DIFF = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n${PATCH}`;
const REVIEW = {
  verdict: 'comment',
  summary: 'one thing',
  score: 70,
  findings: [
    {
      id: 'f1',
      severity: 'WARNING',
      category: 'bug',
      title: 'Limit of one request',
      file: 'src/config.ts',
      start_line: 11,
      end_line: 11,
      rationale: 'r',
      confidence: 0.9,
      kind: 'finding',
    },
  ],
};
const INTENT = { intent: 'Limit requests.', in_scope: [], out_of_scope: [], confidence: 'high' };
const MODELS = ['m-a', 'm-b', 'm-c'];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

/**
 * One fake model for every provider: a review request of a model waits for that model's gate.
 * `autoMs` answers every review after that time instead.
 */
function fakeLlm(opts: { autoMs?: number; holdIntent?: boolean } = {}) {
  const calls: { schema: string; model: string; prompt: string }[] = [];
  const gates = new Map<string, ReturnType<typeof deferred<string | undefined>>>();
  const gate = (model: string) => {
    let found = gates.get(model);
    if (!found) gates.set(model, (found = deferred<string | undefined>()));
    return found;
  };
  const intent = deferred<void>();
  if (!opts.holdIntent) intent.resolve();
  let open = 0;
  let maxOpen = 0;

  const llm: LLMProvider = {
    id: 'openai',
    async completeStructured<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
      calls.push({
        schema: req.schemaName,
        model: req.model,
        prompt: req.messages.map((m) => m.content).join('\n'),
      });
      const answer = (data: unknown): StructuredResult<T> => ({
        data: data as T,
        model: req.model,
        tokensIn: 10,
        tokensOut: 5,
        costUsd: 0.01,
        raw: '',
        attempts: 1,
      });
      if (req.schemaName !== 'Review') {
        await intent.promise;
        return answer(INTENT);
      }
      maxOpen = Math.max(maxOpen, ++open);
      let error: string | undefined;
      if (opts.autoMs !== undefined) await new Promise((r) => setTimeout(r, opts.autoMs));
      else error = await gate(req.model).promise;
      open--;
      if (error) throw new Error(error);
      return answer(REVIEW);
    },
    async listModels() {
      return [];
    },
    async complete() {
      throw new Error('not used');
    },
    async embed() {
      return [];
    },
  };
  return {
    llm,
    calls,
    reviews: () => calls.filter((c) => c.schema === 'Review'),
    maxOpen: () => maxOpen,
    answer: (model: string) => gate(model).resolve(undefined),
    fail: (model: string, message: string) => gate(model).resolve(message),
    releaseIntent: () => intent.resolve(),
  };
}

class CountingGit extends MockGitClient {
  diffs = 0;
  constructor(private onDiff?: () => Promise<UnifiedDiff>) {
    super({ diff: DIFF });
  }
  override async diff(): Promise<UnifiedDiff> {
    this.diffs++;
    return this.onDiff ? this.onDiff() : super.diff();
  }
}

async function until(check: () => boolean | Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const start = Date.now();
  while (!(await check())) {
    if (Date.now() - start > timeoutMs) throw new Error('condition not reached in time');
    await new Promise((r) => setTimeout(r, 20));
  }
}

d('multi-agent start (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let agentIds: string[];
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    const agents = await pg.handle.db
      .insert(t.agents)
      .values(
        MODELS.map((model) => ({
          workspaceId,
          name: `Agent ${model}`,
          provider: 'openai' as const,
          model,
          systemPrompt: 's',
          enabled: false,
        })),
      )
      .returning();
    agentIds = MODELS.map((model) => agents.find((a) => a.model === model)!.id);
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp(
    llm: LLMProvider,
    opts: { git?: CountingGit; deadlineMs?: number; overrides?: ContainerOverrides } = {},
  ) {
    const git = opts.git ?? new CountingGit();
    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        embedder: new MockEmbedder(),
        git,
        llm: { openai: llm, openrouter: llm, anthropic: llm },
        ...(opts.deadlineMs ? { multiRunDeadlineMs: opts.deadlineMs } : {}),
        ...opts.overrides,
      },
    });
    return { app, git };
  }

  async function newPr(opts: { patch?: boolean } = {}) {
    const name = `multi-start-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 1,
        title: 'Limit',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
        body: 'Limits the requests.',
      })
      .returning();
    if (opts.patch !== false) {
      await pg.handle.db
        .insert(t.prFiles)
        .values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH });
    }
    return pr!;
  }

  const start = (app: FastifyInstance, prId: string, ids: string[] = agentIds) =>
    app.inject({ method: 'POST', url: `/pulls/${prId}/multi-agent-run`, payload: { agent_ids: ids } });

  async function started(app: FastifyInstance, prId: string, ids: string[] = agentIds) {
    const res = await start(app, prId, ids);
    expect(res.statusCode).toBe(202);
    return res.json() as MultiAgentRunStarted;
  }

  const runsOf = async (prId: string) =>
    (await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, prId))).sort(
      (a, b) => a.ranAt.getTime() - b.ranAt.getTime(),
    );
  const parentsOf = (prId: string) =>
    pg.handle.db.select().from(t.multiAgentRuns).where(eq(t.multiAgentRuns.prId, prId));
  const reviewsOf = (prId: string) => pg.handle.db.select().from(t.reviews).where(eq(t.reviews.prId, prId));
  const traceOf = async (runId: string) =>
    (await pg.handle.db.select().from(t.runTraces).where(eq(t.runTraces.runId, runId)))[0]?.trace;
  const statusesOf = async (prId: string) => (await runsOf(prId)).map((r) => r.status);

  it('stores one parent with one run for a start of one agent', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();

    const body = await started(app, pr.id, [agentIds[0]!]);

    const parents = await parentsOf(pr.id);
    expect(parents.map((p) => p.id)).toEqual([body.id]);
    const runs = await runsOf(pr.id);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: 'running', multiAgentRunId: body.id, agentId: agentIds[0] });
    expect(body.runs.map((r) => r.run_id)).toEqual([runs[0]!.id]);

    model.answer('m-a');
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });
    await app.close();
  });

  it('stores one parent with one running run per agent, in the order of the ids', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();
    const order = [agentIds[2]!, agentIds[0]!, agentIds[1]!];

    const body = await started(app, pr.id, order);
    expect(body.pr_id).toBe(pr.id);
    expect(body.runs.map((r) => r.agent_id)).toEqual(order);
    expect(body.runs.map((r) => r.agent_name)).toEqual(['Agent m-c', 'Agent m-a', 'Agent m-b']);

    const [parent, ...others] = await parentsOf(pr.id);
    expect(others).toEqual([]);
    expect(parent).toMatchObject({ id: body.id, headSha: 'a1b2c3d4', workspaceId });
    const runs = await runsOf(pr.id);
    expect(runs.map((r) => r.id)).toEqual(body.runs.map((r) => r.run_id));
    for (const run of runs) {
      expect(run).toMatchObject({ status: 'running', source: 'local', multiAgentRunId: body.id });
    }
    expect(runs.map((r) => r.agentName)).toEqual(['Agent m-c', 'Agent m-a', 'Agent m-b']);

    // A new head of the PR leaves the commit of the run alone.
    await pg.handle.db.update(t.pullRequests).set({ headSha: 'ffff0000' }).where(eq(t.pullRequests.id, pr.id));
    expect((await parentsOf(pr.id))[0]!.headSha).toBe('a1b2c3d4');

    MODELS.forEach((m) => model.answer(m));
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    await app.close();
  });

  it('refuses a bad body, an unknown agent and an unknown PR without storing anything', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();
    const nine = Array.from({ length: 9 }, () => randomUUID());

    for (const ids of [[], nine, [agentIds[0]!, agentIds[0]!], ['nope']]) {
      expect((await start(app, pr.id, ids)).statusCode).toBe(422);
    }
    expect((await start(app, pr.id, [agentIds[0]!, agentIds[1]!, randomUUID()])).statusCode).toBe(404);
    expect((await start(app, randomUUID())).statusCode).toBe(404);

    expect(await runsOf(pr.id)).toEqual([]);
    expect(await parentsOf(pr.id)).toEqual([]);
    expect(model.calls).toEqual([]);
    await app.close();
  });

  it('refuses a PR without a diff: no rows and no model request', async () => {
    const model = fakeLlm();
    const git = new CountingGit(async () => ({ raw: '', files: [] }));
    const { app } = await makeApp(model.llm, { git });
    const pr = await newPr({ patch: false });

    const res = await start(app, pr.id);
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('no_diff');
    expect(await runsOf(pr.id)).toEqual([]);
    expect(await parentsOf(pr.id)).toEqual([]);
    expect(model.calls).toEqual([]);
    await app.close();
  });

  it('loads the diff once for a PR without stored patches', async () => {
    const model = fakeLlm({ autoMs: 10 });
    const { app, git } = await makeApp(model.llm);
    const pr = await newPr({ patch: false });

    await started(app, pr.id);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    expect(await statusesOf(pr.id)).toEqual(['done', 'done', 'done']);
    expect(git.diffs).toBe(1);
    await app.close();
  });

  it('prepares once, runs all agents at the same time and logs the run twice', async () => {
    const model = fakeLlm();
    const { app, git } = await makeApp(model.llm);
    const info = vi.spyOn(app.log, 'info');
    const pr = await newPr();

    const body = await started(app, pr.id);
    // Every request is open at once: none has been answered yet.
    await until(() => model.reviews().length === 3);
    expect(model.maxOpen()).toBe(3);
    MODELS.forEach((m) => model.answer(m));
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    expect(git.diffs).toBe(1);
    expect(model.calls).toHaveLength(4);
    expect(model.calls.filter((c) => c.schema !== 'Review')).toHaveLength(1);
    for (const call of model.reviews()) expect(call.prompt).toContain('limit: 1,');

    const parentLines = () =>
      info.mock.calls.filter((c) => typeof c[1] === 'string' && c[1].startsWith('multi-agent:'));
    await until(() => parentLines().length === 2);
    expect(parentLines().map((c) => c[0])).toEqual([
      { id: body.id, prId: pr.id, agents: 3 },
      { id: body.id, statuses: { done: 3 }, durationMs: expect.any(Number), costUsd: expect.any(Number) },
    ]);
    await app.close();
  });

  it('never starts an agent that was stopped during the preparation', async () => {
    const model = fakeLlm({ holdIntent: true });
    const { app } = await makeApp(model.llm);
    const pr = await newPr();

    const body = await started(app, pr.id);
    await until(() => model.calls.length === 1);
    const stopped = body.runs[1]!.run_id;
    expect((await app.inject({ method: 'POST', url: `/runs/${stopped}/cancel` })).statusCode).toBe(200);
    expect(await statusesOf(pr.id)).toEqual(['running', 'cancelled', 'running']);

    model.releaseIntent();
    await until(() => model.reviews().length === 2);
    MODELS.forEach((m) => model.answer(m));
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    expect(model.reviews().map((c) => c.model).sort()).toEqual(['m-a', 'm-c']);
    expect((await runsOf(pr.id))[1]).toMatchObject({ status: 'cancelled', durationMs: null, costUsd: null });
    await app.close();
  });

  it('accepts no second run of a PR while one is running', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();

    const [first, second] = await Promise.all([start(app, pr.id), start(app, pr.id)]);
    const [accepted, refused] = first.statusCode === 202 ? [first, second] : [second, first];
    expect(accepted.statusCode).toBe(202);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toMatchObject({
      code: 'multi_run_in_progress',
      details: { id: accepted.json().id },
    });
    expect(await parentsOf(pr.id)).toHaveLength(1);
    expect(await runsOf(pr.id)).toHaveLength(3);

    await until(() => model.reviews().length === 3);
    MODELS.forEach((m) => model.answer(m));
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    expect((await start(app, pr.id)).statusCode).toBe(202);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 6 });
    await app.close();
  });

  it('fails only the agent whose model fails', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();

    await started(app, pr.id);
    await until(() => model.reviews().length === 3);
    model.fail('m-b', 'provider exploded');
    model.answer('m-a');
    model.answer('m-c');
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    const runs = await runsOf(pr.id);
    expect(runs.map((r) => r.status)).toEqual(['done', 'failed', 'done']);
    expect(runs[1]!.error).toBe('provider exploded');
    await until(async () => (await reviewsOf(pr.id)).length === 2);
    expect((await reviewsOf(pr.id)).map((r) => r.runId).sort()).toEqual([runs[0]!.id, runs[2]!.id].sort());
    await app.close();
  });

  it('stops one agent only, stores its log at once and ignores the late answer', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm);
    const pr = await newPr();

    const body = await started(app, pr.id);
    await until(() => model.reviews().length === 3);
    const [first, second] = body.runs.map((r) => r.run_id);
    for (const runId of [first!, second!]) {
      await app.inject({ method: 'POST', url: `/runs/${runId}/cancel` });
    }
    expect(await statusesOf(pr.id)).toEqual(['cancelled', 'cancelled', 'running']);

    const trace = await app.inject({ method: 'GET', url: `/runs/${first}/trace` });
    expect(trace.statusCode).toBe(200);
    expect(trace.json().log).toContainEqual(expect.objectContaining({ msg: 'Cancelled by user' }));
    const before = await runsOf(pr.id);
    const tracesBefore = [await traceOf(first!), await traceOf(second!)];

    model.answer('m-a');
    model.fail('m-b', 'too late');
    model.answer('m-c');
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    await until(async () => (await reviewsOf(pr.id)).length === 1);
    await new Promise((r) => setTimeout(r, 300));

    const after = await runsOf(pr.id);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[0]).toMatchObject({ error: 'Cancelled by user', costUsd: null });
    expect(after[2]!.status).toBe('done');
    expect([await traceOf(first!), await traceOf(second!)]).toEqual(tracesBefore);
    const reviews = await reviewsOf(pr.id);
    expect(reviews.map((r) => r.runId)).toEqual([after[2]!.id]);
    await app.close();
  });

  it('fails what is still running at the deadline and ignores the late answers', async () => {
    const model = fakeLlm();
    const { app } = await makeApp(model.llm, { deadlineMs: 2000 });
    const pr = await newPr();

    const body = await started(app, pr.id);
    await until(() => model.reviews().length === 3);
    model.answer('m-a');
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });

    const runs = await runsOf(pr.id);
    expect(runs.map((r) => r.status)).toEqual(['done', 'failed', 'failed']);
    for (const run of runs.slice(1)) {
      expect(run).toMatchObject({ error: 'Timed out after 10 minutes', costUsd: null });
      const trace = await app.inject({ method: 'GET', url: `/runs/${run.id}/trace` });
      expect(trace.json().log).toContainEqual(
        expect.objectContaining({ kind: 'error', msg: 'Timed out after 10 minutes' }),
      );
    }
    const traces = [await traceOf(body.runs[1]!.run_id), await traceOf(body.runs[2]!.run_id)];

    model.answer('m-b');
    model.fail('m-c', 'too late');
    await new Promise((r) => setTimeout(r, 500));

    expect(await runsOf(pr.id)).toEqual(runs);
    expect([await traceOf(body.runs[1]!.run_id), await traceOf(body.runs[2]!.run_id)]).toEqual(traces);
    expect((await reviewsOf(pr.id)).map((r) => r.runId)).toEqual([runs[0]!.id]);
    expect((await start(app, pr.id)).statusCode).toBe(202);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 6 });
    await app.close();
  });

  it('fails every agent when the preparation does not end before the deadline', async () => {
    const model = fakeLlm({ holdIntent: true });
    const { app } = await makeApp(model.llm, { deadlineMs: 500 });
    const pr = await newPr();

    await started(app, pr.id);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    for (const run of await runsOf(pr.id)) {
      expect(run).toMatchObject({ status: 'failed', error: 'Timed out after 10 minutes', durationMs: null });
    }
    model.releaseIntent();
    await new Promise((r) => setTimeout(r, 300));
    expect(model.reviews()).toEqual([]);
    await app.close();
  });

  it('fails every agent with the reason when the diff is empty after the start', async () => {
    const model = fakeLlm();
    const pr = await newPr();
    // The stored patches the start saw are gone when the diff is loaded.
    const git = new CountingGit(async () => {
      await pg.handle.db.delete(t.prFiles).where(eq(t.prFiles.prId, pr.id));
      return { raw: '', files: [] };
    });
    const { app } = await makeApp(model.llm, { git });

    await started(app, pr.id);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 3 });
    const runs = await runsOf(pr.id);
    expect(runs.map((r) => r.status)).toEqual(['failed', 'failed', 'failed']);
    expect(new Set(runs.map((r) => r.error))).toEqual(
      new Set(['The PR diff is empty — there is nothing to review']),
    );
    expect(model.calls).toEqual([]);
    await app.close();
  });

  it('leaves the ordinary review sequential, without a parent and without a deadline', async () => {
    const model = fakeLlm({ autoMs: 200 });
    const { app } = await makeApp(model.llm, { deadlineMs: 100 });
    const pr = await newPr();

    const res = await app.inject({ method: 'POST', url: `/pulls/${pr.id}/review`, payload: { all: true } });
    expect(res.statusCode).toBe(200);
    const count = res.json().runs.length as number;
    expect(count).toBeGreaterThan(1);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: count, timeoutMs: 30_000 });

    expect(model.maxOpen()).toBe(1);
    const runs = await runsOf(pr.id);
    expect(runs.every((r) => r.status === 'done' && r.multiAgentRunId === null)).toBe(true);
    expect(await parentsOf(pr.id)).toEqual([]);
    await app.close();
  });

  it('marks the runs a dead process left running as failed on the next start', async () => {
    const pr = await newPr();
    const [parent] = await pg.handle.db
      .insert(t.multiAgentRuns)
      .values({ workspaceId, prId: pr.id, headSha: pr.headSha })
      .returning();
    await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId: pr.id, multiAgentRunId: parent!.id, status: 'running' });

    const { app } = await makeApp(fakeLlm().llm);
    expect(await statusesOf(pr.id)).toEqual(['failed']);
    await app.close();
  });
});
