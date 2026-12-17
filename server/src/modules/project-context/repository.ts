import { and, asc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ProjectContextRepo, SetOwner } from './ports.js';

/**
 * Data access of project context: the attached sets of agents and skills, and the reads the
 * catalogue needs around them. The only place with Drizzle for it; implements `ProjectContextRepo`.
 */
export class ProjectContextRepository implements ProjectContextRepo {
  constructor(private db: Db) {}

  async getRepo(workspaceId: string, repoId: string) {
    const [row] = await this.db
      .select({ id: t.repos.id, clonePath: t.repos.clonePath })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async ownerExists(workspaceId: string, owner: SetOwner): Promise<boolean> {
    const rows =
      owner.kind === 'agent'
        ? await this.db
            .select({ id: t.agents.id })
            .from(t.agents)
            .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.id, owner.id)))
        : await this.db
            .select({ id: t.skills.id })
            .from(t.skills)
            .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, owner.id)));
    return rows.length > 0;
  }

  async activeSkills(agentId: string): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: t.skills.id, name: t.skills.name })
      .from(t.agentSkills)
      .innerJoin(t.skills, eq(t.agentSkills.skillId, t.skills.id))
      .where(
        and(eq(t.agentSkills.agentId, agentId), eq(t.agentSkills.enabled, true), eq(t.skills.enabled, true)),
      )
      .orderBy(asc(t.agentSkills.order));
  }

  async pathsOf(kind: SetOwner['kind'], ids: string[], repoId: string): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    if (ids.length === 0) return out;
    const rows =
      kind === 'agent'
        ? await this.db
            .select({ owner: t.agentContextDocuments.agentId, path: t.agentContextDocuments.path })
            .from(t.agentContextDocuments)
            .where(and(inArray(t.agentContextDocuments.agentId, ids), eq(t.agentContextDocuments.repoId, repoId)))
            .orderBy(asc(t.agentContextDocuments.order))
        : await this.db
            .select({ owner: t.skillContextDocuments.skillId, path: t.skillContextDocuments.path })
            .from(t.skillContextDocuments)
            .where(and(inArray(t.skillContextDocuments.skillId, ids), eq(t.skillContextDocuments.repoId, repoId)))
            .orderBy(asc(t.skillContextDocuments.order));
    for (const r of rows) {
      const list = out.get(r.owner);
      if (list) list.push(r.path);
      else out.set(r.owner, [r.path]);
    }
    return out;
  }

  async replacePaths(
    owner: SetOwner,
    repoId: string,
    next: string[],
    check: (current: string[]) => void,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Two saves of one set run one after the other: the owner row is the lock.
      if (owner.kind === 'agent') {
        await tx.select({ id: t.agents.id }).from(t.agents).where(eq(t.agents.id, owner.id)).for('update');
        const current = await tx
          .select({ path: t.agentContextDocuments.path })
          .from(t.agentContextDocuments)
          .where(and(eq(t.agentContextDocuments.agentId, owner.id), eq(t.agentContextDocuments.repoId, repoId)))
          .orderBy(asc(t.agentContextDocuments.order));
        check(current.map((r) => r.path));
        await tx
          .delete(t.agentContextDocuments)
          .where(and(eq(t.agentContextDocuments.agentId, owner.id), eq(t.agentContextDocuments.repoId, repoId)));
        if (next.length > 0) {
          await tx
            .insert(t.agentContextDocuments)
            .values(next.map((path, order) => ({ agentId: owner.id, repoId, path, order })));
        }
        return;
      }
      await tx.select({ id: t.skills.id }).from(t.skills).where(eq(t.skills.id, owner.id)).for('update');
      const current = await tx
        .select({ path: t.skillContextDocuments.path })
        .from(t.skillContextDocuments)
        .where(and(eq(t.skillContextDocuments.skillId, owner.id), eq(t.skillContextDocuments.repoId, repoId)))
        .orderBy(asc(t.skillContextDocuments.order));
      check(current.map((r) => r.path));
      await tx
        .delete(t.skillContextDocuments)
        .where(and(eq(t.skillContextDocuments.skillId, owner.id), eq(t.skillContextDocuments.repoId, repoId)));
      if (next.length > 0) {
        await tx
          .insert(t.skillContextDocuments)
          .values(next.map((path, order) => ({ skillId: owner.id, repoId, path, order })));
      }
    });
  }

  async usage(workspaceId: string, repoId: string): Promise<{ agentId: string; path: string }[]> {
    const own = await this.db
      .select({ agentId: t.agentContextDocuments.agentId, path: t.agentContextDocuments.path })
      .from(t.agentContextDocuments)
      .innerJoin(t.agents, eq(t.agentContextDocuments.agentId, t.agents.id))
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agentContextDocuments.repoId, repoId)));
    const viaSkills = await this.db
      .select({ agentId: t.agentSkills.agentId, path: t.skillContextDocuments.path })
      .from(t.skillContextDocuments)
      .innerJoin(t.skills, eq(t.skillContextDocuments.skillId, t.skills.id))
      .innerJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(
        and(
          eq(t.agents.workspaceId, workspaceId),
          eq(t.skillContextDocuments.repoId, repoId),
          eq(t.agentSkills.enabled, true),
          eq(t.skills.enabled, true),
        ),
      );
    return [...own, ...viaSkills];
  }
}
