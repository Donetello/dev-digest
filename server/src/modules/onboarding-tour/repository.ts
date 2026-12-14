import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { parseStoredRecord, stripNul, type TourRecord } from './domain/record.js';
import type { OnboardingTourRepo } from './ports.js';

/** Kind of the clone job (`repos/constants.ts` belongs to a sibling module: the literal is repeated). */
const CLONE_JOB_KIND = 'clone';

/**
 * Data access of the onboarding tour: the only place with Drizzle for it. Implements `OnboardingTourRepo`;
 * reads the existing tables `repos`, `jobs` and `onboarding`.
 */
export class OnboardingTourRepository implements OnboardingTourRepo {
  constructor(private db: Db) {}

  async getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined> {
    const [row] = await this.db
      .select({ id: t.repos.id, clonePath: t.repos.clonePath })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async cloneJobActive(repoId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.jobs.id })
      .from(t.jobs)
      .where(
        and(
          eq(t.jobs.kind, CLONE_JOB_KIND),
          inArray(t.jobs.status, ['queued', 'running']),
          sql`${t.jobs.payload}->>'repoId' = ${repoId}`,
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async read(repoId: string): Promise<TourRecord | null> {
    const [row] = await this.db.select({ json: t.onboarding.json }).from(t.onboarding).where(eq(t.onboarding.repoId, repoId));
    return row ? parseStoredRecord(row.json) : null;
  }

  async save(repoId: string, record: TourRecord): Promise<boolean> {
    const json = stripNul(record);
    return this.db.transaction(async (tx) => {
      const [locked] = await tx.select({ id: t.repos.id }).from(t.repos).where(eq(t.repos.id, repoId)).for('update');
      if (!locked) return false;
      const generatedAt = new Date(json.last_generation.at);
      const at = Number.isNaN(generatedAt.getTime()) ? new Date() : generatedAt;
      await tx
        .insert(t.onboarding)
        .values({ repoId, json, generatedAt: at })
        .onConflictDoUpdate({ target: t.onboarding.repoId, set: { json, generatedAt: at } });
      return true;
    });
  }
}
