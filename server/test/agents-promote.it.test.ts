import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[agents-promote] Docker not available — skipping integration tests.');

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

d('POST /agents/:id/versions/:version/promote', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let workspaceId: string;
  let agentId: string;

  const db = () => pg.handle.db;
  const promote = (id: string, version: number) =>
    app.inject({ method: 'POST', url: `/agents/${id}/versions/${version}/promote` });

  beforeAll(async () => {
    pg = await startPg();
    workspaceId = (await seed(db())).workspaceId;
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: db(),
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
    const [a] = await db()
      .insert(t.agents)
      .values({
        workspaceId,
        name: 'promote-me',
        provider: 'openrouter',
        model: 'current-model',
        systemPrompt: 'current prompt',
        strategy: 'map-reduce',
        version: 8,
      })
      .returning();
    agentId = a!.id;
    await db().insert(t.agentVersions).values({
      agentId,
      version: 6,
      configJson: {
        provider: 'openai',
        model: 'old-model',
        system_prompt: 'old prompt',
        output_schema: null,
        strategy: 'single-pass',
        ci_fail_on: 'critical',
        repo_intel: false,
        skills: [],
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('AC-72: promoting v6 of an agent at v8 creates v9 with the config of v6', async () => {
    const res = await promote(agentId, 6);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      id: agentId,
      version: 9,
      provider: 'openai',
      model: 'old-model',
      system_prompt: 'old prompt',
      strategy: 'single-pass',
      ci_fail_on: 'critical',
      repo_intel: false,
    });
    const [row] = await db()
      .select()
      .from(t.agentVersions)
      .where(and(eq(t.agentVersions.agentId, agentId), eq(t.agentVersions.version, 9)));
    expect(row?.configJson).toMatchObject({ model: 'old-model', system_prompt: 'old prompt', strategy: 'single-pass' });
  });

  it('A-F: promoting a version equal to the current config still makes a new version', async () => {
    const res = await promote(agentId, 9);
    expect(res.statusCode).toBe(200);
    expect(res.json().version).toBe(10);
  });

  it('AC-73: an unknown version is 404 and the agent is unchanged', async () => {
    const before = (await db().select().from(t.agents).where(eq(t.agents.id, agentId)))[0]!;
    const res = await promote(agentId, 99);
    expect(res.statusCode).toBe(404);
    const after = (await db().select().from(t.agents).where(eq(t.agents.id, agentId)))[0]!;
    expect(after.version).toBe(before.version);
    expect(after.model).toBe(before.model);
  });

  it('an invalid stored snapshot is 422 and the agent is unchanged', async () => {
    await db().insert(t.agentVersions).values({
      agentId,
      version: 2,
      configJson: { provider: 'not-a-provider', model: 5 },
    });
    const before = (await db().select().from(t.agents).where(eq(t.agents.id, agentId)))[0]!;
    const res = await promote(agentId, 2);
    expect(res.statusCode).toBe(422);
    expect(JSON.stringify(res.json())).toContain('validation_error');
    const after = (await db().select().from(t.agents).where(eq(t.agents.id, agentId)))[0]!;
    expect(after.version).toBe(before.version);
    expect(after.model).toBe(before.model);
  });

  it('skill links stay as they are', async () => {
    const [skill] = await db()
      .insert(t.skills)
      .values({ workspaceId, name: 'linked', description: 'd', type: 'custom', source: 'manual', body: 'b' })
      .returning();
    await db().insert(t.agentSkills).values({ agentId, skillId: skill!.id, order: 0, enabled: true });
    expect((await promote(agentId, 6)).statusCode).toBe(200);
    const links = await db().select().from(t.agentSkills).where(eq(t.agentSkills.agentId, agentId));
    expect(links).toHaveLength(1);
  });

  it('another workspace or unknown agent -> 404', async () => {
    expect((await promote(UNKNOWN, 6)).statusCode).toBe(404);
    const [ws] = await db().insert(t.workspaces).values({ name: 'other' } as never).returning();
    const [other] = await db()
      .insert(t.agents)
      .values({ workspaceId: ws!.id, name: 'foreign', provider: 'openai', model: 'm', systemPrompt: 'p' })
      .returning();
    expect((await promote(other!.id, 1)).statusCode).toBe(404);
  });
});
