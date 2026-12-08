import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockGitHubClient } from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[agents-skills] Docker not available — skipping integration tests.');

type Link = { agent_id: string; skill_id: string; order: number; enabled: boolean };

/** FR-20/FR-21: an agent's ordered skill links and the counts derived from them. */
d('/agents/:id/skills', () => {
  let pg: PgFixture;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let agentId: string;
  let s1: string;
  let s2: string;

  const createSkill = async (name: string) => {
    const res = await app.inject({
      method: 'POST',
      url: '/skills',
      payload: { name, description: 'd', type: 'custom', body: `# ${name}` },
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  };
  const setLinks = (id: string, links: { skill_id: string; enabled: boolean }[]) =>
    app.inject({ method: 'POST', url: `/agents/${id}/skills`, payload: { links } });
  const getLinks = async (id: string) => (await app.inject({ method: 'GET', url: `/agents/${id}/skills` })).json() as Link[];
  const skillCount = async (id: string) => {
    const agents = (await app.inject({ method: 'GET', url: '/agents' })).json() as { id: string; skill_count: number }[];
    return agents.find((a) => a.id === id)?.skill_count;
  };

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    app = await buildApp({
      config,
      db: pg.handle.db,
      overrides: { git: new MockGitClient(), github: new MockGitHubClient() },
    });
    agentId = (await app.inject({ method: 'GET', url: '/agents' })).json()[0].id;
    s1 = await createSkill('link-one');
    s2 = await createSkill('link-two');
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('POST { links } stores the order and the per-agent switch, and GET returns them', async () => {
    const res = await setLinks(agentId, [
      { skill_id: s2, enabled: true },
      { skill_id: s1, enabled: false },
    ]);
    expect(res.statusCode).toBe(200);
    const expected = [
      { agent_id: agentId, skill_id: s2, order: 0, enabled: true },
      { agent_id: agentId, skill_id: s1, order: 1, enabled: false },
    ];
    expect(res.json()).toEqual(expected);
    expect(await getLinks(agentId)).toEqual(expected);
  });

  it('a second POST replaces the whole set', async () => {
    await setLinks(agentId, [{ skill_id: s1, enabled: true }]);
    expect(await getLinks(agentId)).toEqual([{ agent_id: agentId, skill_id: s1, order: 0, enabled: true }]);
  });

  it('rejects a duplicate skill (422), an unknown skill (404) and an unknown agent (404)', async () => {
    const dup = await setLinks(agentId, [
      { skill_id: s1, enabled: true },
      { skill_id: s1, enabled: false },
    ]);
    expect(dup.statusCode).toBe(422);

    const missing = randomUUID();
    const unknownSkill = await setLinks(agentId, [{ skill_id: missing, enabled: true }]);
    expect(unknownSkill.statusCode).toBe(404);
    expect(unknownSkill.json().error.details).toMatchObject({ skill_ids: [missing] });

    expect((await setLinks(randomUUID(), [{ skill_id: s1, enabled: true }])).statusCode).toBe(404);
    expect(await getLinks(agentId)).toHaveLength(1);
  });

  it('skill_count counts every link, off ones too, and the skill lists the agent', async () => {
    await setLinks(agentId, [
      { skill_id: s1, enabled: false },
      { skill_id: s2, enabled: true },
    ]);
    expect(await skillCount(agentId)).toBe(2);
    const detail = (await app.inject({ method: 'GET', url: `/skills/${s1}` })).json();
    expect(detail.agents.map((a: { id: string }) => a.id)).toContain(agentId);
  });

  it('deleting a skill drops its link and the count follows', async () => {
    expect((await app.inject({ method: 'DELETE', url: `/skills/${s1}` })).json()).toEqual({ ok: true });
    expect(await getLinks(agentId)).toEqual([{ agent_id: agentId, skill_id: s2, order: 1, enabled: true }]);
    expect(await skillCount(agentId)).toBe(1);
  });
});
