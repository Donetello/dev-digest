import { and, asc, eq } from 'drizzle-orm';
import { FeatureModelChoice } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { ConventionRecord, ConventionsRepo, NewConvention } from './ports.js';

type ConventionRow = typeof t.conventions.$inferSelect;

function toRecord(row: ConventionRow): ConventionRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    // `repo_id` is nullable in the table; every row written here has one.
    repoId: row.repoId ?? '',
    rule: row.rule,
    category: row.category,
    evidencePath: row.evidencePath ?? '',
    evidenceSnippet: row.evidenceSnippet ?? '',
    evidenceStartLine: row.evidenceStartLine,
    evidenceEndLine: row.evidenceEndLine,
    confidence: row.confidence ?? 0,
    accepted: row.accepted,
    rejected: row.rejected,
    createdAt: row.createdAt,
  };
}

/** Conventions data access; the only place with Drizzle for conventions. Every query is scoped by workspace. */
export class ConventionsRepository implements ConventionsRepo {
  constructor(private db: Db) {}

  async getRepo(workspaceId: string, repoId: string) {
    const [row] = await this.db
      .select({ id: t.repos.id, clonePath: t.repos.clonePath })
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, repoId)));
    return row;
  }

  async getModelChoice(workspaceId: string) {
    const [row] = await this.db
      .select({ value: t.settings.value })
      .from(t.settings)
      .where(and(eq(t.settings.workspaceId, workspaceId), eq(t.settings.key, 'feature_models')));
    const value = row?.value;
    if (!value || typeof value !== 'object') return undefined;
    const parsed = FeatureModelChoice.safeParse((value as Record<string, unknown>).conventions);
    return parsed.success ? parsed.data : undefined;
  }

  async list(workspaceId: string, repoId: string): Promise<ConventionRecord[]> {
    const rows = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)))
      .orderBy(asc(t.conventions.createdAt), asc(t.conventions.id));
    return rows.map(toRecord);
  }

  async replacePending(workspaceId: string, repoId: string, rows: NewConvention[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .delete(t.conventions)
        .where(
          and(
            eq(t.conventions.workspaceId, workspaceId),
            eq(t.conventions.repoId, repoId),
            eq(t.conventions.accepted, false),
            eq(t.conventions.rejected, false),
          ),
        );
      if (rows.length === 0) return;
      // Distinct created_at keeps the model's order in `list` (one `now()` would tie them).
      const base = Date.now();
      await tx
        .insert(t.conventions)
        .values(rows.map((r, i) => ({ ...r, workspaceId, repoId, createdAt: new Date(base + i) })));
    });
  }

  async get(workspaceId: string, id: string): Promise<ConventionRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.conventions)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)));
    return row ? toRecord(row) : undefined;
  }

  async update(
    workspaceId: string,
    id: string,
    patch: { rule?: string; accepted?: boolean; rejected?: boolean },
  ): Promise<ConventionRecord | undefined> {
    const [row] = await this.db
      .update(t.conventions)
      .set(patch)
      .where(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.id, id)))
      .returning();
    return row ? toRecord(row) : undefined;
  }
}
