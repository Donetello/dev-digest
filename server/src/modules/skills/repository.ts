import { and, asc, count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import {
  SkillNameTakenError,
  type NewSkill,
  type SkillChange,
  type SkillRecord,
  type SkillVersionRecord,
  type SkillVersionSummary,
  type SkillWithUsage,
} from './domain.js';
import type { SkillsRepo } from './ports.js';

type SkillRow = typeof t.skills.$inferSelect;

function toRecord(row: SkillRow): SkillRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description,
    type: row.type,
    // `imported_file` exists in the column enum and in the contract since M1.
    source: row.source,
    body: row.body,
    enabled: row.enabled,
    vetted: row.vetted,
    version: row.version,
    createdAt: row.createdAt,
  };
}

/** Postgres unique violation (23505), possibly wrapped by drizzle in `cause`. */
function isUniqueViolation(err: unknown): boolean {
  for (let e: unknown = err; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

/** Skills data access; the only place with Drizzle for skills. Scoping rules: see `SkillsRepo`. */
export class SkillsRepository implements SkillsRepo {
  constructor(private db: Db) {}

  async list(workspaceId: string): Promise<SkillWithUsage[]> {
    const rows = await this.db
      .select({ skill: t.skills, agentCount: count(t.agentSkills.agentId) })
      .from(t.skills)
      .leftJoin(t.agentSkills, eq(t.agentSkills.skillId, t.skills.id))
      .where(eq(t.skills.workspaceId, workspaceId))
      .groupBy(t.skills.id)
      .orderBy(asc(t.skills.createdAt), asc(t.skills.name));
    return rows.map((r) => ({ ...toRecord(r.skill), agentCount: Number(r.agentCount) }));
  }

  async get(workspaceId: string, id: string): Promise<SkillRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)));
    return row ? toRecord(row) : undefined;
  }

  async agentsUsing(skillId: string): Promise<{ id: string; name: string }[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agentSkills)
      .innerJoin(t.agents, eq(t.agentSkills.agentId, t.agents.id))
      .where(eq(t.agentSkills.skillId, skillId))
      .orderBy(asc(t.agents.name));
  }

  async insert(workspaceId: string, input: NewSkill, note: string): Promise<SkillRecord> {
    try {
      return await this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(t.skills)
          .values({ ...input, workspaceId, version: 1 })
          .returning();
        await tx.insert(t.skillVersions).values({ skillId: row!.id, version: 1, body: row!.body, note });
        return toRecord(row!);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new SkillNameTakenError(input.name);
      throw err;
    }
  }

  async update(
    workspaceId: string,
    id: string,
    decide: (current: SkillRecord) => SkillChange,
  ): Promise<SkillRecord | undefined> {
    const patchName: { value?: string } = {};
    try {
      return await this.db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(t.skills)
          .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
          .for('update');
        if (!current) return undefined;
        const change = decide(toRecord(current));
        patchName.value = change.patch.name;
        const nextVersion = current.version + (change.bumpVersion ? 1 : 0);
        const [row] = await tx
          .update(t.skills)
          .set({ ...change.patch, version: nextVersion })
          .where(eq(t.skills.id, id))
          .returning();
        if (change.bumpVersion) {
          await tx
            .insert(t.skillVersions)
            .values({ skillId: id, version: nextVersion, body: row!.body, note: change.newVersionNote });
        }
        return toRecord(row!);
      });
    } catch (err) {
      if (isUniqueViolation(err) && patchName.value) throw new SkillNameTakenError(patchName.value);
      throw err;
    }
  }

  async delete(workspaceId: string, id: string): Promise<boolean> {
    const rows = await this.db
      .delete(t.skills)
      .where(and(eq(t.skills.workspaceId, workspaceId), eq(t.skills.id, id)))
      .returning({ id: t.skills.id });
    return rows.length > 0;
  }

  async listVersions(skillId: string): Promise<SkillVersionSummary[]> {
    return this.db
      .select({ version: t.skillVersions.version, note: t.skillVersions.note, createdAt: t.skillVersions.createdAt })
      .from(t.skillVersions)
      .where(eq(t.skillVersions.skillId, skillId))
      .orderBy(desc(t.skillVersions.version));
  }

  async getVersion(skillId: string, version: number): Promise<SkillVersionRecord | undefined> {
    const [r] = await this.db
      .select()
      .from(t.skillVersions)
      .where(and(eq(t.skillVersions.skillId, skillId), eq(t.skillVersions.version, version)));
    return r ? { version: r.version, note: r.note, body: r.body, createdAt: r.createdAt } : undefined;
  }
}

