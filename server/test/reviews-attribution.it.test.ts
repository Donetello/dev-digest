import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import type { RunSummary } from '@devdigest/shared';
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

d('agent name and parent of a run (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;
  let prSeq = 0;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const app = () =>
    buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        github: new MockGitHubClient(),
        embedder: new MockEmbedder(),
        git: new MockGitClient({ diff: DIFF }),
        llm: { openai: new MockLLMProvider('openai', { structured: REVIEW }) },
      },
    });

  async function newPr() {
    const name = `attribution-${prSeq++}`;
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
      })
      .returning();
    await pg.handle.db
      .insert(t.prFiles)
      .values({ prId: pr!.id, path: 'src/config.ts', additions: 1, deletions: 0, patch: PATCH });
    return pr!;
  }

  it('keeps the name of the start after a rename and after the agent is deleted', async () => {
    const api = await app();
    const pr = await newPr();
    const agent = (
      await api.inject({
        method: 'POST',
        url: '/agents',
        payload: { name: 'Old name', provider: 'openai', model: 'gpt-4.1', system_prompt: 's' },
      })
    ).json();
    const runs = async (): Promise<RunSummary[]> =>
      (await api.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();

    const started = await api.inject({
      method: 'POST',
      url: `/pulls/${pr.id}/review`,
      payload: { agentId: agent.id },
    });
    expect(started.statusCode).toBe(200);
    await waitForPrRuns(pg.handle.db, pr.id, { expected: 1 });

    await api.inject({ method: 'PUT', url: `/agents/${agent.id}`, payload: { name: 'New name' } });
    expect((await runs())[0]).toMatchObject({ agent_name: 'Old name', multi_agent_run_id: null });

    expect((await api.inject({ method: 'DELETE', url: `/agents/${agent.id}` })).statusCode).toBeLessThan(300);
    expect((await runs())[0]).toMatchObject({ agent_id: null, agent_name: 'Old name' });

    await api.close();
  });

  it('answers a run without a stored name as before', async () => {
    const api = await app();
    const pr = await newPr();
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name: 'Current', provider: 'openai', model: 'gpt-4.1', systemPrompt: 's' })
      .returning();
    await pg.handle.db
      .insert(t.agentRuns)
      .values({ workspaceId, agentId: agent!.id, prId: pr.id, status: 'done' });
    const runs = async (): Promise<RunSummary[]> =>
      (await api.inject({ method: 'GET', url: `/pulls/${pr.id}/runs` })).json();

    expect((await runs())[0]).toMatchObject({ agent_name: 'Current', multi_agent_run_id: null });

    await pg.handle.db.delete(t.agents).where(eq(t.agents.id, agent!.id));
    expect((await runs())[0]).toMatchObject({ agent_id: null, agent_name: null });

    await api.close();
  });
});
