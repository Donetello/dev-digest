import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { DbOrTx } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { ReviewFindingRefs, SmartDiffSourceFile } from '../domain.js';
import type { SmartDiffRepo } from '../ports.js';

/**
 * Data access of Smart Diff: reads only. The only place with Drizzle for this
 * use case; it implements the `SmartDiffRepo` port from `ports.ts`. Which review
 * counts and which findings are dismissed is decided in the domain, not here.
 */
export class SmartDiffRepository implements SmartDiffRepo {
  constructor(private db: DbOrTx) {}

  async hasPull(workspaceId: string, prId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    return row !== undefined;
  }

  async listFiles(prId: string): Promise<SmartDiffSourceFile[]> {
    return this.db
      .select({ path: t.prFiles.path, additions: t.prFiles.additions, deletions: t.prFiles.deletions })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId))
      .orderBy(asc(t.prFiles.path));
  }

  async listReviewFindings(prId: string): Promise<ReviewFindingRefs[]> {
    const reviews = await this.db
      .select({ id: t.reviews.id, agentId: t.reviews.agentId })
      .from(t.reviews)
      .where(eq(t.reviews.prId, prId))
      .orderBy(desc(t.reviews.createdAt));
    if (reviews.length === 0) return [];
    const rows = await this.db
      .select({
        reviewId: t.findings.reviewId,
        file: t.findings.file,
        startLine: t.findings.startLine,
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
      findings: rows
        .filter((f) => f.reviewId === review.id)
        .map((f) => ({ file: f.file, startLine: f.startLine, dismissed: f.dismissedAt != null })),
    }));
  }
}
