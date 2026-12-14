import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, notInArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { Review } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import {
  MockCommittedFileReader,
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

/**
 * Project context in a review run: the attached documents of the agent and of its active skills
 * reach the prompt in full, in order, and are recorded in the trace and the Live log.
 */

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = (env: Record<string, string> = {}) =>
  loadConfig({ ...process.env, NODE_ENV: 'test', ...env } as NodeJS.ProcessEnv);

/** The PR changes `specs/a.md`, an attached document: the run must still read the clone's version. */
const DIFF = `diff --git a/specs/a.md b/specs/a.md
--- a/specs/a.md
+++ b/specs/a.md
@@ -1,2 +1,2 @@
-old line
+the text of the pull request
 context`;

const REVIEW_FIXTURE: Review = { verdict: 'comment', summary: 'ok', score: 90, findings: [] };

const FIRST_LINE = 'Project documents of the reviewed repository, for reference';

let seq = 0;

d('Project context in a review run (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let reader: MockCommittedFileReader;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function makeApp(opts: { verbose?: boolean; logs?: unknown[] } = {}) {
    reader = new MockCommittedFileReader({});
    const llm = new MockLLMProvider('openai', { structuredBySchema: { Review: REVIEW_FIXTURE } });
    const app = await buildApp({
      config: config(opts.verbose ? { PROMPT_LOG_VERBOSE: 'true' } : {}),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        git: new MockGitClient({ diff: DIFF }),
        embedder: new MockEmbedder(),
        committedFiles: reader,
        llm: { openai: llm },
      },
    });
    if (opts.logs) {
      const sink = opts.logs;
      const capture = (obj: unknown, msg?: string) => void sink.push({ obj, msg });
      const log = {
        info: capture,
        warn: capture,
        error: capture,
        debug: capture,
        trace: capture,
        fatal: capture,
        child: () => log,
        level: 'trace',
        silent: capture,
      };
      app.addHook('onRequest', async (req) => {
        (req as unknown as { log: unknown }).log = log;
      });
    }
    const reviewCalls = () =>
      llm.calls.filter((c) => c.method === 'completeStructured' && (c.req as { schemaName: string }).schemaName === 'Review');
    return { app, reviewCalls };
  }

  async function setupPr() {
    const name = `ctx-run-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}`, clonePath: '/clone' })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 7,
        title: 'Change a spec',
        author: 'marisa.koch',
        branch: 'feat/spec',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 1,
        filesCount: 1,
        status: 'needs_review',
        body: null,
      })
      .returning();
    await pg.handle.db.insert(t.prFiles).values({
      prId: pr!.id,
      path: 'specs/a.md',
      additions: 1,
      deletions: 1,
      patch: '@@ -1,2 +1,2 @@\n-old line\n+the text of the pull request\n context',
    });
    await pg.handle.db.insert(t.prCommits).values({ prId: pr!.id, sha: 'a1b2c3d4', message: 'x', author: 'marisa.koch' });
    return { repo: repo!, pr: pr! };
  }

  async function newAgent(app: FastifyInstance, name = `ctx-agent-${seq++}`): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/agents',
      payload: { name, provider: 'openai', model: 'gpt-4.1', system_prompt: 'review' },
    });
    return res.json().id as string;
  }

  async function newSkill(enabled = true): Promise<string> {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId, name: `ctx-skill-${seq++}`, description: 'd', type: 'rubric', source: 'manual', body: 'skill body', enabled })
      .returning({ id: t.skills.id });
    return s!.id;
  }

  async function attach(app: FastifyInstance, kind: 'agents' | 'skills', id: string, repoId: string, paths: string[]) {
    const res = await app.inject({ method: 'PUT', url: `/${kind}/${id}/context`, payload: { repo_id: repoId, paths } });
    expect(res.statusCode).toBe(200);
  }

  async function review(app: FastifyInstance, prId: string, payload: object) {
    const before = (await pg.handle.db.select().from(t.agentRuns).where(eq(t.agentRuns.prId, prId))).length;
    const body = (await app.inject({ method: 'POST', url: `/pulls/${prId}/review`, payload })).json();
    const runs = await waitForPrRuns(pg.handle.db, prId, { expected: before + body.runs.length });
    return { body, runs };
  }

  /** The trace is saved right after the run turns `done`: poll it. */
  async function traceOf(app: FastifyInstance, runId: string) {
    for (let i = 0; i < 100; i++) {
      const res = await app.inject({ method: 'GET', url: `/runs/${runId}/trace` });
      if (res.statusCode === 200) return res.json();
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`trace of run ${runId} was not saved in time`);
  }

  const userMessageOf = (call: { req: unknown }): string =>
    (call.req as { messages: { role: string; content: string }[] }).messages
      .filter((m) => m.role === 'user')
      .map((m) => m.content)
      .join('\n');

  it('AC-41/50/51/54: documents in prompt order, recorded in the trace, unchanged when the document later changes', async () => {
    const { app, reviewCalls } = await makeApp();
    const { repo, pr } = await setupPr();
    reader.files = {
      'specs/a.md': 'AAAA first document',
      'specs/b.md': 'B'.repeat(40),
      'specs/c.md': 'CCCC third document',
      'specs/d.md': 'DDDD must never be sent',
    };
    const agent = await newAgent(app);
    const skillOn = await newSkill(true);
    const skillOff = await newSkill(false);
    await pg.handle.db.insert(t.agentSkills).values([
      { agentId: agent, skillId: skillOn, order: 0, enabled: true },
      { agentId: agent, skillId: skillOff, order: 1, enabled: true },
    ]);
    await attach(app, 'agents', agent, repo.id, ['specs/a.md', 'specs/b.md']);
    await attach(app, 'skills', skillOn, repo.id, ['specs/b.md', 'specs/c.md']);
    await attach(app, 'skills', skillOff, repo.id, ['specs/d.md']);

    const { body } = await review(app, pr.id, { agentId: agent });
    expect(reviewCalls()).toHaveLength(1);
    const prompt = userMessageOf(reviewCalls()[0]!);
    expect(prompt).toContain('## Project context');
    const at = (s: string) => prompt.indexOf(s);
    expect(at('### specs/a.md')).toBeGreaterThan(at(FIRST_LINE));
    expect(at('### specs/a.md')).toBeLessThan(at('### specs/b.md'));
    expect(at('### specs/b.md')).toBeLessThan(at('### specs/c.md'));
    expect(prompt).not.toContain('DDDD');
    expect(prompt).not.toContain('### specs/d.md');
    // The PR changes specs/a.md, but the prompt carries the clone's text (the default branch).
    expect(prompt).toContain('AAAA first document');

    const trace = await traceOf(app, body.runs[0].run_id);
    expect(trace.specs_read).toEqual(['specs/a.md', 'specs/b.md', 'specs/c.md']);
    expect(trace.project_context).toEqual([
      { path: 'specs/a.md', tokens: Math.ceil('AAAA first document'.length / 4) },
      { path: 'specs/b.md', tokens: 10 },
      { path: 'specs/c.md', tokens: Math.ceil('CCCC third document'.length / 4) },
    ]);
    expect(trace.prompt_assembly.specs).toContain('### specs/a.md');
    expect(trace.prompt_assembly.specs.startsWith(FIRST_LINE)).toBe(true);

    // The trace keeps what was sent, even when the document changes afterwards.
    reader.files = { ...reader.files, 'specs/a.md': 'changed afterwards' };
    const again = await traceOf(app, body.runs[0].run_id);
    expect(again.prompt_assembly.specs).toContain('AAAA first document');
    expect(again.prompt_assembly.specs).not.toContain('changed afterwards');
    expect(again.project_context).toEqual(trace.project_context);
    await app.close();
  });

  it('AC-42: a 250 KB document arrives with its last line', async () => {
    const { app, reviewCalls } = await makeApp();
    const { repo, pr } = await setupPr();
    reader.files = { 'docs/big.md': `${'line of text\n'.repeat(19_000)}THE-VERY-LAST-LINE` };
    expect(Buffer.byteLength(reader.files['docs/big.md'] as string)).toBeGreaterThan(245_000);
    expect(Buffer.byteLength(reader.files['docs/big.md'] as string)).toBeLessThan(262_144);
    const agent = await newAgent(app);
    await attach(app, 'agents', agent, repo.id, ['docs/big.md']);

    await review(app, pr.id, { agentId: agent });
    expect(userMessageOf(reviewCalls()[0]!)).toContain('THE-VERY-LAST-LINE');
    await app.close();
  });

  it('AC-47/48: one good and one missing document - the run completes, the line is in the live log and the stored log', async () => {
    const { app, reviewCalls } = await makeApp();
    const { repo, pr } = await setupPr();
    reader.files = { 'specs/a.md': 'good text', 'specs/b.md': 'soon gone' };
    const agent = await newAgent(app);
    await attach(app, 'agents', agent, repo.id, ['specs/a.md', 'specs/b.md']);
    delete reader.files['specs/b.md'];

    const { body, runs } = await review(app, pr.id, { agentId: agent });
    expect(runs[0]!.status).toBe('done');
    expect(userMessageOf(reviewCalls()[0]!)).toContain('good text');
    const line = 'Project context: 1 of 2 documents loaded — specs/a.md (≈3 tokens); skipped: specs/b.md (missing)';
    const trace = await traceOf(app, body.runs[0].run_id);
    expect(trace.log.map((l: { msg: string }) => l.msg)).toContain(line);
    expect(trace.specs_read).toEqual(['specs/a.md']);
    // The live stream of the run carried it as well (the bus buffer is what the SSE replays).
    expect(app.container.runBus.buffer(body.runs[0].run_id).map((e) => e.msg)).toContain(line);
    await app.close();
  });

  it('AC-46: only a missing document - the prompt of a run without documents, project_context empty', async () => {
    const { app, reviewCalls } = await makeApp();
    const { repo, pr } = await setupPr();
    reader.files = { 'specs/a.md': 'will be gone' };
    const withDoc = await newAgent(app);
    const without = await newAgent(app);
    await attach(app, 'agents', withDoc, repo.id, ['specs/a.md']);
    reader.files = {};

    const a = await review(app, pr.id, { agentId: withDoc });
    const b = await review(app, pr.id, { agentId: without });
    expect(reviewCalls()).toHaveLength(2);
    const [first, second] = reviewCalls().map(userMessageOf) as [string, string];
    expect(first).toBe(second);
    expect(first).not.toContain('## Project context');

    const trace = await traceOf(app, a.body.runs[0].run_id);
    expect(trace.project_context).toEqual([]);
    expect(trace.specs_read).toEqual([]);
    expect(trace.prompt_assembly.specs).toBeNull();
    expect(trace.log.map((l: { msg: string }) => l.msg)).toContain(
      'Project context: 0 of 1 documents loaded; skipped: specs/a.md (missing)',
    );
    const untouched = await traceOf(app, b.body.runs[0].run_id);
    expect(untouched.log.map((l: { msg: string }) => l.msg)).toContain('Project context: none attached');
    await app.close();
  });

  it('AC-49: a run for all enabled agents gives each agent its own documents; NFR-1: the same number of model calls', async () => {
    const { app, reviewCalls } = await makeApp();
    const { repo, pr } = await setupPr();
    reader.files = { 'specs/a.md': 'UNIQUE-ALPHA', 'specs/b.md': 'UNIQUE-BETA' };
    const one = await newAgent(app, `all-one-${seq++}`);
    const two = await newAgent(app, `all-two-${seq++}`);
    await attach(app, 'agents', one, repo.id, ['specs/a.md']);
    await attach(app, 'agents', two, repo.id, ['specs/b.md']);
    // Only these two (and the seeded ones, which have no documents) take part in the batch.
    await pg.handle.db.update(t.agents).set({ enabled: false }).where(notInArray(t.agents.id, [one, two]));

    const { body, runs } = await review(app, pr.id, { all: true });
    // One review call per enabled agent, documents or not.
    expect(reviewCalls()).toHaveLength(body.runs.length);
    expect(runs.every((r) => r.status === 'done')).toBe(true);

    const owner = new Map<string, string>([[one, 'UNIQUE-ALPHA'], [two, 'UNIQUE-BETA']]);
    for (const run of runs) {
      const trace = await traceOf(app, run.id);
      const mine = owner.get(run.agentId!);
      const other = [...owner.values()].find((v) => v !== mine);
      if (!mine) {
        expect(trace.prompt_assembly.specs).toBeNull();
        continue;
      }
      expect(trace.prompt_assembly.specs).toContain(mine);
      expect(trace.prompt_assembly.specs).not.toContain(other!);
    }
    await app.close();
  });

  it('NFR-3: a unique phrase of a document never reaches the log, also with the verbose prompt log', async () => {
    const logs: unknown[] = [];
    const { app, reviewCalls } = await makeApp({ verbose: true, logs });
    const { repo, pr } = await setupPr();
    reader.files = { 'specs/a.md': 'the secret phrase ZEBRA-QUOKKA-7731 lives here' };
    const agent = await newAgent(app);
    await attach(app, 'agents', agent, repo.id, ['specs/a.md']);

    await review(app, pr.id, { agentId: agent });
    expect(userMessageOf(reviewCalls()[0]!)).toContain('ZEBRA-QUOKKA-7731');
    const text = JSON.stringify(logs);
    expect(logs.length).toBeGreaterThan(0);
    expect(text).toContain('prompt.assembled');
    expect(text).not.toContain('ZEBRA-QUOKKA-7731');
    await app.close();
  });
});
