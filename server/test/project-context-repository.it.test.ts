import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import * as t from '../src/db/schema.js';
import { ProjectContextRepository } from '../src/modules/project-context/repository.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
if (!hasDocker) console.warn('[project-context-repository] Docker not available - skipping integration tests.');

d('ProjectContextRepository (Postgres)', () => {
  let pg: PgFixture;
  let repo: ProjectContextRepository;
  let ws: string;
  let seq = 0;

  beforeAll(async () => {
    pg = await startPg();
    repo = new ProjectContextRepository(pg.handle.db);
    const [w] = await pg.handle.db.insert(t.workspaces).values({ name: 'w1' }).returning({ id: t.workspaces.id });
    ws = w!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  async function newRepo() {
    const name = `r${seq++}`;
    const [r] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws, owner: 'acme', name, fullName: `acme/${name}`, clonePath: '/clone' })
      .returning({ id: t.repos.id });
    return r!.id;
  }
  async function newAgent(enabledSkillLinks: { skillId: string; enabled: boolean }[] = [], name = `a${seq++}`) {
    const [a] = await pg.handle.db
      .insert(t.agents)
      .values({ workspaceId: ws, name, provider: 'openai', model: 'gpt-4o-mini', systemPrompt: 'x' })
      .returning({ id: t.agents.id });
    if (enabledSkillLinks.length) {
      await pg.handle.db
        .insert(t.agentSkills)
        .values(enabledSkillLinks.map((l, i) => ({ agentId: a!.id, skillId: l.skillId, enabled: l.enabled, order: i })));
    }
    return a!.id;
  }
  async function newSkill(enabled = true, name = `s${seq++}`) {
    const [s] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId: ws, name, description: 'd', type: 'rubric', source: 'manual', body: 'b', enabled })
      .returning({ id: t.skills.id });
    return s!.id;
  }

  it('keeps a set per repository, in order (AC-23, AC-24)', async () => {
    const r1 = await newRepo();
    const r2 = await newRepo();
    const agent = await newAgent();
    const skill = await newSkill();
    await repo.replacePaths({ kind: 'agent', id: agent }, r1, ['specs/b.md', 'specs/a.md'], () => {});
    await repo.replacePaths({ kind: 'skill', id: skill }, r1, ['docs/x.md'], () => {});

    expect((await repo.pathsOf('agent', [agent], r1)).get(agent)).toEqual(['specs/b.md', 'specs/a.md']);
    expect((await repo.pathsOf('skill', [skill], r1)).get(skill)).toEqual(['docs/x.md']);
    expect((await repo.pathsOf('agent', [agent], r2)).get(agent)).toBeUndefined();
    expect((await repo.pathsOf('skill', [skill], r2)).size).toBe(0);
  });

  it('replaces the whole set and keeps the new order', async () => {
    const r = await newRepo();
    const agent = await newAgent();
    await repo.replacePaths({ kind: 'agent', id: agent }, r, ['specs/a.md', 'specs/b.md', 'specs/c.md'], () => {});
    await repo.replacePaths({ kind: 'agent', id: agent }, r, ['specs/c.md', 'specs/a.md'], () => {});
    expect((await repo.pathsOf('agent', [agent], r)).get(agent)).toEqual(['specs/c.md', 'specs/a.md']);
    await repo.replacePaths({ kind: 'agent', id: agent }, r, [], () => {});
    expect((await repo.pathsOf('agent', [agent], r)).size).toBe(0);
  });

  it('a check that throws keeps the old set and sees it', async () => {
    const r = await newRepo();
    const skill = await newSkill();
    await repo.replacePaths({ kind: 'skill', id: skill }, r, ['specs/a.md'], () => {});
    let seen: string[] = [];
    await expect(
      repo.replacePaths({ kind: 'skill', id: skill }, r, ['specs/z.md'], (current) => {
        seen = current;
        throw new Error('refused');
      }),
    ).rejects.toThrow('refused');
    expect(seen).toEqual(['specs/a.md']);
    expect((await repo.pathsOf('skill', [skill], r)).get(skill)).toEqual(['specs/a.md']);
  });

  it('deleting the agent, the skill or the repository removes its rows (AC-34)', async () => {
    const r = await newRepo();
    const agent = await newAgent();
    const skill = await newSkill();
    const agent2 = await newAgent();
    const skill2 = await newSkill();
    for (const [kind, id] of [['agent', agent], ['skill', skill], ['agent', agent2], ['skill', skill2]] as const) {
      await repo.replacePaths({ kind, id }, r, ['specs/a.md'], () => {});
    }
    const db = pg.handle.db;
    await db.delete(t.agents).where(eq(t.agents.id, agent));
    await db.delete(t.skills).where(eq(t.skills.id, skill));
    expect((await repo.pathsOf('agent', [agent], r)).size).toBe(0);
    expect((await repo.pathsOf('skill', [skill], r)).size).toBe(0);
    expect((await repo.pathsOf('agent', [agent2], r)).size).toBe(1);

    await db.delete(t.repos).where(eq(t.repos.id, r));
    expect(await db.select().from(t.agentContextDocuments).where(eq(t.agentContextDocuments.repoId, r))).toEqual([]);
    expect(await db.select().from(t.skillContextDocuments).where(eq(t.skillContextDocuments.repoId, r))).toEqual([]);
  });

  it('activeSkills leaves out a switched-off link and a switched-off skill, in link order', async () => {
    const on1 = await newSkill(true, 'on-first');
    const off = await newSkill(false, 'skill-off');
    const linkOff = await newSkill(true, 'link-off');
    const on2 = await newSkill(true, 'on-second');
    const agent = await newAgent([
      { skillId: on1, enabled: true },
      { skillId: off, enabled: true },
      { skillId: linkOff, enabled: false },
      { skillId: on2, enabled: true },
    ]);
    expect((await repo.activeSkills(agent)).map((s) => s.name)).toEqual(['on-first', 'on-second']);
  });

  it('usage counts own and active-skill paths, leaves out switched-off skills, keeps switched-off agents', async () => {
    const r = await newRepo();
    const skillOn = await newSkill(true);
    const skillOff = await newSkill(false);
    const skillLinkOff = await newSkill(true);
    const a = await newAgent([
      { skillId: skillOn, enabled: true },
      { skillId: skillOff, enabled: true },
      { skillId: skillLinkOff, enabled: false },
    ]);
    const b = await newAgent([{ skillId: skillOn, enabled: true }]);
    await pg.handle.db.update(t.agents).set({ enabled: false }).where(eq(t.agents.id, b));
    await repo.replacePaths({ kind: 'agent', id: a }, r, ['specs/own.md'], () => {});
    await repo.replacePaths({ kind: 'skill', id: skillOn }, r, ['docs/on.md'], () => {});
    await repo.replacePaths({ kind: 'skill', id: skillOff }, r, ['docs/off.md'], () => {});
    await repo.replacePaths({ kind: 'skill', id: skillLinkOff }, r, ['docs/link-off.md'], () => {});

    const rows = (await repo.usage(ws, r)).map((u) => `${u.agentId === a ? 'A' : 'B'}:${u.path}`).sort();
    expect(rows).toEqual(['A:docs/on.md', 'A:specs/own.md', 'B:docs/on.md']);
  });

  it('getRepo and ownerExists are scoped to the workspace', async () => {
    const r = await newRepo();
    const agent = await newAgent();
    const [other] = await pg.handle.db.insert(t.workspaces).values({ name: 'w-other' }).returning({ id: t.workspaces.id });
    expect(await repo.getRepo(ws, r)).toEqual({ id: r, clonePath: '/clone' });
    expect(await repo.getRepo(other!.id, r)).toBeUndefined();
    expect(await repo.ownerExists(ws, { kind: 'agent', id: agent })).toBe(true);
    expect(await repo.ownerExists(other!.id, { kind: 'agent', id: agent })).toBe(false);
    expect(await repo.ownerExists(ws, { kind: 'skill', id: agent })).toBe(false);
  });
});
