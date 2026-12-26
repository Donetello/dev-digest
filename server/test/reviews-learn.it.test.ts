import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { waitForPrRuns } from './helpers/runs.js';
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

const PATCH = '@@ -10,3 +10,4 @@\n   port: 3000,\n+  limit: 1,\n   redisUrl: x,';
const DIFF = `diff --git a/src/config.ts b/src/config.ts\n--- a/src/config.ts\n+++ b/src/config.ts\n${PATCH}`;
const REVIEW = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };

d('learn from a finding (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let llm: MockLLMProvider;
  let workspaceId: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
    llm = new MockLLMProvider('openai', { structured: REVIEW });
    app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: llm },
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function newPr() {
    const name = `learn-${seq++}`;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId,
        repoId: repo!.id,
        number: 42,
        title: 'Limit',
        author: 'a',
        branch: 'f',
        base: 'main',
        headSha: 'a1b2c3d4',
        additions: 1,
        deletions: 0,
        filesCount: 1,
        status: 'needs_review',
      })
      .returning();
    await pg.handle.db
      .insert(t.prFiles)
      .values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH });
    return pr!;
  }

  /** A stored finding of a run of an agent with the given name. */
  async function newFinding(
    prId: string,
    agentName: string,
    values: Partial<typeof t.findings.$inferInsert> = {},
  ) {
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: agentName, provider: 'openai', model: 'gpt-4.1', systemPrompt: 's' })
      .returning();
    const [run] = await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, prId, agentId: agent!.id, agentName, status: 'done' })
      .returning();
    const [review] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId, prId, agentId: agent!.id, runId: run!.id, kind: 'review' })
      .returning();
    const [finding] = await pg.handle.db
      .insert(t.findings)
      .values({
        reviewId: review!.id,
        file: 'src/config.ts',
        startLine: 11,
        endLine: 12,
        severity: 'WARNING',
        category: 'bug',
        title: 'Zebra limit of one request',
        rationale: 'The zebra limiter blocks everyone.',
        suggestion: 'Raise the zebra limit.',
        confidence: 0.7,
        ...values,
      })
      .returning();
    return { agent: agent!, finding: finding! };
  }

  const learn = (findingId: string) => app.inject({ method: 'POST', url: `/findings/${findingId}/learn` });
  const learningsOf = async (repoId: string) =>
    pg.handle.db.select().from(t.memory).where(eq(t.memory.repoId, repoId));

  it('stores one learning with the texts and the source, whatever the decision is', async () => {
    const pr = await newPr();
    const at = new Date();
    const findings = [
      (await newFinding(pr.id, 'Undecided')).finding,
      (await newFinding(pr.id, 'Accepted', { acceptedAt: at })).finding,
      (await newFinding(pr.id, 'Dismissed', { dismissedAt: at, suggestion: null })).finding,
    ];
    const calls = llm.calls.length;

    for (const finding of findings) {
      const res = await learn(finding.id);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        finding: { id: finding.id, title: finding.title, start_line: 11, severity: 'WARNING' },
      });
    }

    const rows = await learningsOf(pr.repoId);
    expect(rows).toHaveLength(3);
    const of = (id: string) => rows.find((r) => (r.sources as { finding_id: string }[])[0]!.finding_id === id);
    expect(of(findings[0]!.id)).toMatchObject({
      workspaceId,
      scope: 'repo',
      kind: 'learning',
      confidence: 0.7,
      content: 'Zebra limit of one request\n\nThe zebra limiter blocks everyone.\n\nRaise the zebra limit.',
      sources: [
        {
          pr: 42,
          context: 'src/config.ts:11-12 · Undecided',
          finding_id: findings[0]!.id,
          file: 'src/config.ts',
          start_line: 11,
          end_line: 12,
          agent_name: 'Undecided',
        },
      ],
    });
    expect(of(findings[2]!.id)!.content).toBe('Zebra limit of one request\n\nThe zebra limiter blocks everyone.');
    expect(llm.calls.length).toBe(calls);
  });

  it('returns the existing learning the second time', async () => {
    const pr = await newPr();
    const { finding } = await newFinding(pr.id, 'Twice');

    const first = (await learn(finding.id)).json();
    const second = (await learn(finding.id)).json();

    expect(second.memoryId).toBe(first.memoryId);
    expect(await learningsOf(pr.repoId)).toHaveLength(1);
  });

  it('keeps the stored name of a deleted agent in the source', async () => {
    const pr = await newPr();
    const { agent, finding } = await newFinding(pr.id, 'Gone');
    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, agent.id));

    expect((await learn(finding.id)).statusCode).toBe(200);
    const [row] = await learningsOf(pr.repoId);
    expect(row!.sources).toMatchObject([{ agent_name: 'Gone' }]);
  });

  it('answers 404 for a finding that is gone or of another workspace', async () => {
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const pr = await newPr();
    const { finding } = await newFinding(pr.id, 'Foreign');
    await pg.handle.db
      .update(t.pullRequests)
      .set({ workspaceId: other!.id })
      .where(eq(t.pullRequests.id, pr.id));

    expect((await learn(randomUUID())).statusCode).toBe(404);
    expect((await learn(finding.id)).statusCode).toBe(404);
    expect(await learningsOf(pr.repoId)).toEqual([]);
  });

  it('sends no learning to the model of a later review', async () => {
    const pr = await newPr();
    const { agent, finding } = await newFinding(pr.id, 'Later');
    await learn(finding.id);
    await pg.handle.db.delete(t.reviews).where(eq(t.reviews.prId, pr.id));
    const before = llm.calls.length;

    const res = await app.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentId: agent.id },
    });
    expect(res.statusCode).toBe(200);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 2 });

    const prompts = JSON.stringify(llm.calls.slice(before));
    expect(prompts).toContain('limit: 1,');
    expect(prompts.toLowerCase()).not.toContain('zebra');
  });
});
