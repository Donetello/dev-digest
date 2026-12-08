import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { SkillsRepository } from '../src/modules/skills/repository.js';
import { SkillNameTakenError, planSkillUpdate } from '../src/modules/skills/domain.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[skills-repository] Docker not available — skipping integration tests.');

const input = {
  name: 'edge-cases',
  description: 'Use when tests cover only typical inputs',
  type: 'rubric' as const,
  body: '# v1',
  enabled: true,
  source: 'manual' as const,
  vetted: true,
};

d('SkillsRepository (Postgres)', () => {
  let pg: PgFixture;
  let repo: SkillsRepository;
  let ws: string;
  let ws2: string;

  beforeAll(async () => {
    pg = await startPg();
    const db = pg.handle.db;
    repo = new SkillsRepository(db);
    [{ id: ws }] = await db.insert(t.workspaces).values({ name: 'w1' }).returning({ id: t.workspaces.id }) as [{ id: string }];
    [{ id: ws2 }] = await db.insert(t.workspaces).values({ name: 'w2' }).returning({ id: t.workspaces.id }) as [{ id: string }];
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function agent(name: string) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws, name, provider: 'openai', model: 'gpt-4o-mini', systemPrompt: 'x' })
      .returning({ id: t.agents.id });
    return a!.id;
  }

  it('insert writes version 1 with its note', async () => {
    const s = await repo.insert(ws, { ...input, name: 'ins' }, 'Initial version');
    expect(s.version).toBe(1);
    const [v1] = await repo.listVersions(s.id);
    expect(v1).toMatchObject({ version: 1, note: 'Initial version' });
    expect(v1).not.toHaveProperty('body'); // the history list never carries bodies
    expect(await repo.getVersion(s.id, 1)).toMatchObject({ version: 1, body: '# v1' });
  });

  it('counts linked agents from agent_skills', async () => {
    const linked = await repo.insert(ws, { ...input, name: 'linked' }, 'n');
    const lonely = await repo.insert(ws, { ...input, name: 'lonely' }, 'n');
    const a1 = await agent('Security Reviewer');
    const a2 = await agent('Custom Mentor');
    await pg.handle.db.insert(t.agentSkills).values([
      { agentId: a1, skillId: linked.id, order: 0 },
      { agentId: a2, skillId: linked.id, order: 0 },
    ]);
    const list = await repo.list(ws);
    expect(list.find((s) => s.id === linked.id)!.agentCount).toBe(2);
    expect(list.find((s) => s.id === lonely.id)!.agentCount).toBe(0);
    expect((await repo.agentsUsing(linked.id)).map((a) => a.name)).toEqual(['Custom Mentor', 'Security Reviewer']);
  });

  it('a duplicate name in the same workspace throws SkillNameTakenError', async () => {
    await repo.insert(ws, { ...input, name: 'dup' }, 'n');
    await expect(repo.insert(ws, { ...input, name: 'dup' }, 'n')).rejects.toBeInstanceOf(SkillNameTakenError);
    await expect(repo.insert(ws2, { ...input, name: 'dup' }, 'n')).resolves.toMatchObject({ name: 'dup' });
    const other = await repo.insert(ws, { ...input, name: 'dup-2' }, 'n');
    await expect(repo.update(ws, other.id, () => ({ patch: { name: 'dup' }, bumpVersion: false, newVersionNote: null })))
      .rejects.toBeInstanceOf(SkillNameTakenError);
  });

  it('two concurrent body saves get versions 2 and 3', async () => {
    const s = await repo.insert(ws, { ...input, name: 'race' }, 'n');
    await Promise.all([
      repo.update(ws, s.id, (c) => planSkillUpdate(c, { body: '# a' })),
      repo.update(ws, s.id, (c) => planSkillUpdate(c, { body: '# b' })),
    ]);
    expect((await repo.get(ws, s.id))!.version).toBe(3);
    expect((await repo.listVersions(s.id)).map((v) => v.version)).toEqual([3, 2, 1]);
  });

  it('an update without a body change writes no version row', async () => {
    const s = await repo.insert(ws, { ...input, name: 'quiet' }, 'n');
    const u = await repo.update(ws, s.id, (c) => planSkillUpdate(c, { description: 'New', body: '# v1' }));
    expect(u).toMatchObject({ version: 1, description: 'New' });
    expect(await repo.listVersions(s.id)).toHaveLength(1);
  });

  it('get / update / delete are scoped to the workspace', async () => {
    const s = await repo.insert(ws, { ...input, name: 'scoped' }, 'n');
    expect(await repo.get(ws2, s.id)).toBeUndefined();
    expect(await repo.update(ws2, s.id, () => ({ patch: {}, bumpVersion: false, newVersionNote: null }))).toBeUndefined();
    expect(await repo.delete(ws2, s.id)).toBe(false);
  });

  it('delete cascades links and versions', async () => {
    const s = await repo.insert(ws, { ...input, name: 'gone' }, 'n');
    const a = await agent('Linked');
    await pg.handle.db.insert(t.agentSkills).values({ agentId: a, skillId: s.id, order: 0 });
    expect(await repo.delete(ws, s.id)).toBe(true);
    expect(await pg.handle.db.select().from(t.agentSkills).where(eq(t.agentSkills.skillId, s.id))).toEqual([]);
    expect(await repo.listVersions(s.id)).toEqual([]);
  });
});
