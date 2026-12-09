import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { seed } from '../src/db/seed.js';
import { AgentsRepository } from '../src/modules/agents/repository.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

/**
 * Agent writes are multi-statement (row + immutable version snapshot). They
 * must be atomic and serialised per agent: two concurrent config edits may not
 * compute the same next version (the second snapshot used to be dropped
 * silently by ON CONFLICT DO NOTHING).
 */
d('agents repository — transactional writes (Testcontainers pg)', () => {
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

  it('concurrent config updates each get their own version and snapshot', async () => {
    const repo = new AgentsRepository(pg.handle.db);
    const agent = await repo.insert({
      workspaceId,
      name: 'Concurrent',
      provider: 'openai',
      model: 'gpt-4.1',
      systemPrompt: 'v1',
    });

    const prompts = ['a', 'b', 'c', 'd'];
    await Promise.all(prompts.map((p) => repo.update(workspaceId, agent.id, { systemPrompt: p })));

    const after = await repo.getById(workspaceId, agent.id);
    const versions = await repo.listVersions(agent.id);
    expect(after!.version).toBe(1 + prompts.length);
    expect(versions.map((v) => v.version).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5]);
    // the live row matches its newest snapshot
    const newest = versions.find((v) => v.version === after!.version)!;
    expect((newest.configJson as { system_prompt: string }).system_prompt).toBe(after!.systemPrompt);
  });

  it('setSkills replaces links atomically (a failing insert keeps the old links)', async () => {
    const repo = new AgentsRepository(pg.handle.db);
    const agent = await repo.insert({
      workspaceId,
      name: 'Skills',
      provider: 'openai',
      model: 'gpt-4.1',
      systemPrompt: 'x',
    });
    const [skill] = await pg.handle.db
      .insert(t.skills)
      .values({ workspaceId, name: 'tx', description: 'd', type: 'custom', source: 'manual', body: 'b' })
      .returning();
    await repo.setSkills(agent.id, [{ skillId: skill!.id, enabled: true }]);

    // second id violates the FK → the whole replace must roll back
    await expect(
      repo.setSkills(agent.id, [
        { skillId: skill!.id, enabled: true },
        { skillId: '00000000-0000-0000-0000-000000000000', enabled: true },
      ]),
    ).rejects.toThrow();
    expect(await repo.skillIdsForAgent(agent.id)).toEqual([skill!.id]);
  });
});
