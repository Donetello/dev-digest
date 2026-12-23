import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { AgentRunEstimate } from '@devdigest/shared';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

d('GET /agents/run-estimates (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  const newAgent = async (name: string) => {
    const [agent] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId, name, provider: 'openai', model: 'gpt-4.1', systemPrompt: 's' })
      .returning();
    return agent!.id;
  };

  it('uses the 5 newest done local runs of the current model, over all PRs', async () => {
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'estimates', fullName: 'acme/estimates' })
      .returning();
    const prs = await pg.handle.db
      .insert(t.pullRequests)
      .values(
        [1, 2].map((number) => ({
          workspaceId,
          repoId: repo!.id,
          number,
          title: 'x',
          author: 'a',
          branch: 'f',
          base: 'main',
          headSha: 'abc',
          additions: 1,
          deletions: 0,
          filesCount: 1,
          status: 'needs_review' as const,
        })),
      )
      .returning();
    const timed = await newAgent('timed');
    const unpriced = await newAgent('unpriced');
    const fresh = await newAgent('fresh');

    let minute = 0;
    const runOf = (
      agentId: string,
      durationMs: number,
      o: Partial<typeof t.agentRuns.$inferInsert> = {},
    ): typeof t.agentRuns.$inferInsert => ({
      workspaceId,
      agentId,
      prId: prs[minute % 2]!.id,
      provider: 'openai',
      model: 'gpt-4.1',
      status: 'done',
      durationMs,
      costUsd: durationMs / 1_000_000,
      ranAt: new Date(Date.UTC(2026, 0, 1, 0, minute++)),
      ...o,
    });
    await pg.handle.db.insert(t.agentRuns).values([
      // The oldest one: the sixth counting run.
      runOf(timed, 100_000),
      runOf(timed, 6000),
      runOf(timed, 7000),
      runOf(timed, 8000),
      runOf(timed, 9000),
      runOf(timed, 30_000),
      // Newer than all of the above, and none of them counts.
      runOf(timed, 1, { status: 'failed' }),
      runOf(timed, 1, { source: 'ci' }),
      runOf(timed, 1, { model: 'gpt-4.1-mini' }),
      runOf(timed, 1, { provider: 'openrouter' }),
      runOf(unpriced, 4000, { costUsd: null }),
    ]);

    const app = await buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: { secrets: new MockSecretsProvider() },
    });
    const res = await app.inject({ method: 'GET', url: '/agents/run-estimates' });
    expect(res.statusCode).toBe(200);
    const estimates: AgentRunEstimate[] = res.json();
    const of = (id: string) => estimates.find((e) => e.agent_id === id);

    expect(of(timed)).toEqual({ agent_id: timed, duration_ms: 8000, cost_usd: 0.008, runs_used: 5 });
    expect(of(unpriced)).toEqual({ agent_id: unpriced, duration_ms: 4000, cost_usd: null, runs_used: 1 });
    expect(of(fresh)).toEqual({ agent_id: fresh, duration_ms: null, cost_usd: null, runs_used: 0 });
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json();
    expect(estimates).toHaveLength(agents.length);

    await app.close();
  });
});
