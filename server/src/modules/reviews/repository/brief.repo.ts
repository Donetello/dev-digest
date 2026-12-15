import { and, desc, eq, inArray, max } from 'drizzle-orm';
import type { Db } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { BriefReviewIn } from '../domain/brief-facts.js';
import { parseStoredBrief, stripNul, toStoredJson, type StoredBrief } from '../domain/brief-record.js';
import type { BriefPull, BriefRepo } from '../ports.js';

/**
 * Data access of the PR brief: the facts it reads and the single `pr_brief` row per PR it writes. The only place
 * with Drizzle for this use case; it implements the `BriefRepo` port from `ports.ts`. Which findings count and
 * which are outdated is decided in the domain, not here.
 */
export class BriefRepository implements BriefRepo {
  constructor(private db: Db) {}

  async getPull(workspaceId: string, prId: string): Promise<BriefPull | undefined> {
    const [row] = await this.db
      .select({
        id: t.pullRequests.id,
        number: t.pullRequests.number,
        title: t.pullRequests.title,
        headSha: t.pullRequests.headSha,
        lastReviewedSha: t.pullRequests.lastReviewedSha,
        owner: t.repos.owner,
        name: t.repos.name,
      })
      .from(t.pullRequests)
      .innerJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!row) return undefined;
    return {
      id: row.id,
      number: row.number,
      title: row.title,
      headSha: row.headSha,
      lastReviewedSha: row.lastReviewedSha,
      repo: { owner: row.owner, name: row.name },
    };
  }

  async listFiles(prId: string): Promise<{ path: string; additions: number; deletions: number }[]> {
    return this.db
      .select({ path: t.prFiles.path, additions: t.prFiles.additions, deletions: t.prFiles.deletions })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId));
  }

  async listReviews(prId: string): Promise<BriefReviewIn[]> {
    const reviews = await this.db
      .select({
        id: t.reviews.id,
        agentId: t.reviews.agentId,
        createdAt: t.reviews.createdAt,
        ranAt: t.agentRuns.ranAt,
      })
      .from(t.reviews)
      .leftJoin(t.agentRuns, eq(t.agentRuns.id, t.reviews.runId))
      .where(eq(t.reviews.prId, prId))
      .orderBy(desc(t.reviews.createdAt));
    if (reviews.length === 0) return [];
    const rows = await this.db
      .select({
        reviewId: t.findings.reviewId,
        file: t.findings.file,
        startLine: t.findings.startLine,
        severity: t.findings.severity,
        title: t.findings.title,
        dismissedAt: t.findings.dismissedAt,
      })
      .from(t.findings)
      .where(
        inArray(
          t.findings.reviewId,
          reviews.map((r) => r.id),
        ),
      );
    return reviews.map((review) => ({
      reviewId: review.id,
      agentId: review.agentId,
      startedAt: review.ranAt ?? review.createdAt,
      findings: rows
        .filter((f) => f.reviewId === review.id)
        .map((f) => ({
          file: f.file,
          startLine: f.startLine,
          severity: f.severity,
          title: f.title,
          dismissed: f.dismissedAt != null,
        })),
    }));
  }

  async freshness(prId: string): Promise<{ intentUpdatedAt: Date | null; lastReviewAt: Date | null }> {
    const [intent] = await this.db.select({ at: t.prIntent.updatedAt }).from(t.prIntent).where(eq(t.prIntent.prId, prId));
    const [review] = await this.db.select({ at: max(t.reviews.createdAt) }).from(t.reviews).where(eq(t.reviews.prId, prId));
    return { intentUpdatedAt: intent?.at ?? null, lastReviewAt: review?.at ?? null };
  }

  async read(prId: string): Promise<StoredBrief | null> {
    const [row] = await this.db.select({ json: t.prBrief.json }).from(t.prBrief).where(eq(t.prBrief.prId, prId));
    return row ? parseStoredBrief(row.json) : null;
  }

  async save(prId: string, record: StoredBrief): Promise<boolean> {
    const json = stripNul(toStoredJson(record));
    return this.db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(eq(t.pullRequests.id, prId))
        .for('update');
      if (!locked) return false;
      await tx
        .insert(t.prBrief)
        .values({ prId, json })
        .onConflictDoUpdate({ target: t.prBrief.prId, set: { json } });
      return true;
    });
  }
}
