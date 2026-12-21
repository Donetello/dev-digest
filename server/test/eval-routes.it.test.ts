import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient, MockSecretsProvider } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[eval-routes] Docker not available — skipping integration tests.');

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

/** AC-76 / AC-82: a migrated empty database plus the app, with no secrets and no model override. */
d('eval pipeline on a freshly migrated database', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let agentId: string;

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    const s = await seed(db);
    const [agent] = await db.select().from(t.agents).where(eq(t.agents.workspaceId, s.workspaceId)).limit(1);
    agentId = agent!.id;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient(), secrets: new MockSecretsProvider() },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('the four eval tables exist and the old expected_output column is gone', async () => {
    const db = pg.handle.db;
    const tables = await db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_name like 'eval_%'`,
    );
    expect([...tables].map((r) => r.table_name).sort()).toEqual([
      'eval_case_results',
      'eval_cases',
      'eval_datasets',
      'eval_runs',
    ]);
    const old = await db.execute(
      sql`select 1 from information_schema.columns where table_name = 'eval_cases' and column_name = 'expected_output'`,
    );
    expect([...old]).toHaveLength(0);
  });

  it('the read routes answer 200 / 404 without any model or key', async () => {
    const cases = await app.inject({ method: 'GET', url: `/eval-cases?owner_kind=agent&owner_id=${agentId}` });
    expect(cases.statusCode).toBe(200);
    expect(cases.json()).toMatchObject({ cases: [], dataset_version: 0 });

    const runs = await app.inject({ method: 'GET', url: `/eval-runs?owner_kind=agent&owner_id=${agentId}` });
    expect(runs.statusCode).toBe(200);
    expect(runs.json()).toEqual([]);

    expect((await app.inject({ method: 'GET', url: '/eval/dashboard' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/eval-runs/${UNKNOWN}` })).statusCode).toBe(404);
  });

  it('starting a run on an agent without cases is 422 no_cases (before any key is needed)', async () => {
    const res = await app.inject({ method: 'POST', url: `/agents/${agentId}/eval-runs` });
    expect(res.statusCode).toBe(422);
    expect(res.json().error.code).toBe('no_cases');
  });
});
