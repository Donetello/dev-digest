import { and, asc, eq } from 'drizzle-orm';
import { IntentConfidence, IntentSource } from '@devdigest/shared';
import { z } from 'zod';
import type { DbOrTx } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { NewStoredIntent, PullForIntent, StoredIntent } from '../domain.js';
import type { IntentRepo } from '../ports.js';

type IntentRow = typeof t.prIntent.$inferSelect;

const Sources = z.array(IntentSource);

/** Row → domain. The columns are plain text/jsonb, so the enum and the list are re-validated on the way out. */
function toStored(row: IntentRow): StoredIntent {
  const confidence = IntentConfidence.safeParse(row.confidence);
  const sources = Sources.safeParse(row.sources);
  return {
    prId: row.prId,
    intent: row.intent,
    inScope: row.inScope,
    outOfScope: row.outOfScope,
    confidence: confidence.success ? confidence.data : 'low',
    sources: sources.success ? sources.data : [],
    provider: row.provider,
    model: row.model,
    headSha: row.headSha,
    inputHash: row.inputHash,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd,
    updatedAt: row.updatedAt,
  };
}

/**
 * Data access of the intent layer: the PR facts the step reads and the single
 * `pr_intent` row per PR it writes. The only place with Drizzle for this use
 * case; it implements the `IntentRepo` port from `ports.ts`.
 */
export class IntentRepository implements IntentRepo {
  constructor(private db: DbOrTx) {}

  async getPull(workspaceId: string, prId: string): Promise<PullForIntent | undefined> {
    const [row] = await this.db
      .select({
        id: t.pullRequests.id,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        body: t.pullRequests.body,
        branch: t.pullRequests.branch,
        headSha: t.pullRequests.headSha,
        owner: t.repos.owner,
        name: t.repos.name,
        clonePath: t.repos.clonePath,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return undefined;
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      body: row.body,
      branch: row.branch,
      headSha: row.headSha,
      repo: { owner: row.owner, name: row.name, clonePath: row.clonePath },
    };
  }

  async listCommitMessages(prId: string, limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ message: t.prCommits.message })
      .from(t.prCommits)
      .where(eq(t.prCommits.prId, prId))
      .orderBy(asc(t.prCommits.committedAt))
      .limit(limit);
    return rows.map((r) => r.message);
  }

  async listFiles(
    prId: string,
  ): Promise<{ path: string; additions: number; deletions: number; patch: string | null }[]> {
    return this.db
      .select({
        path: t.prFiles.path,
        additions: t.prFiles.additions,
        deletions: t.prFiles.deletions,
        patch: t.prFiles.patch,
      })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  async get(prId: string): Promise<StoredIntent | undefined> {
    const [row] = await this.db.select().from(t.prIntent).where(eq(t.prIntent.prId, prId));
    return row ? toStored(row) : undefined;
  }

  async upsert(prId: string, value: NewStoredIntent): Promise<StoredIntent> {
    const columns = {
      intent: value.intent,
      inScope: value.inScope,
      outOfScope: value.outOfScope,
      confidence: value.confidence,
      sources: value.sources,
      provider: value.provider,
      model: value.model,
      headSha: value.headSha,
      inputHash: value.inputHash,
      tokensIn: value.tokensIn,
      tokensOut: value.tokensOut,
      costUsd: value.costUsd,
    };
    const [row] = await this.db
      .insert(t.prIntent)
      .values({ prId, ...columns })
      .onConflictDoUpdate({ target: t.prIntent.prId, set: { ...columns, updatedAt: new Date() } })
      .returning();
    if (!row) throw new Error('pr_intent upsert returned no row');
    return toStored(row);
  }
}
