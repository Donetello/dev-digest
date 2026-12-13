import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { DbOrTx } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { RunRecord, RunReviewRecord } from '../domain.js';
import type { RunResultRepo } from '../ports.js';

/**
 * Data access of the run-result use case: reads only. Implements the
 * `RunResultRepo` port; which review counts and the status normalisation are
 * decided in the domain, not here.
 */
export class RunResultRepository implements RunResultRepo {
  constructor(private db: DbOrTx) {}

  async getRun(workspaceId: string, runId: string): Promise<RunRecord | undefined> {
    const [row] = await this.db
      .select({
        id: t.agentRuns.id,
        prId: t.agentRuns.prId,
        prNumber: t.pullRequests.number,
        repoFullName: t.repos.fullName,
        agentId: t.agentRuns.agentId,
        agentName: t.agents.name,
        status: t.agentRuns.status,
        error: t.agentRuns.error,
        ranAt: t.agentRuns.ranAt,
        durationMs: t.agentRuns.durationMs,
      })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .leftJoin(t.pullRequests, eq(t.pullRequests.id, t.agentRuns.prId))
      .leftJoin(t.repos, eq(t.repos.id, t.pullRequests.repoId))
      .where(and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.id, runId)));
    return row;
  }

  async listReviews(workspaceId: string, runId: string): Promise<RunReviewRecord[]> {
    const reviews = await this.db
      .select({
        id: t.reviews.id,
        verdict: t.reviews.verdict,
        summary: t.reviews.summary,
        score: t.reviews.score,
        createdAt: t.reviews.createdAt,
      })
      .from(t.reviews)
      .where(and(eq(t.reviews.workspaceId, workspaceId), eq(t.reviews.runId, runId)))
      .orderBy(desc(t.reviews.createdAt));
    if (reviews.length === 0) return [];
    const rows = await this.db
      .select({
        id: t.findings.id,
        reviewId: t.findings.reviewId,
        severity: t.findings.severity,
        category: t.findings.category,
        title: t.findings.title,
        file: t.findings.file,
        startLine: t.findings.startLine,
        endLine: t.findings.endLine,
        rationale: t.findings.rationale,
        suggestion: t.findings.suggestion,
        confidence: t.findings.confidence,
        dismissedAt: t.findings.dismissedAt,
      })
      .from(t.findings)
      .where(
        inArray(
          t.findings.reviewId,
          reviews.map((r) => r.id),
        ),
      )
      .orderBy(asc(t.findings.file), asc(t.findings.startLine));
    return reviews.map((review) => ({
      ...review,
      findings: rows
        .filter((f) => f.reviewId === review.id)
        .map(({ reviewId: _reviewId, dismissedAt, ...f }) => ({ ...f, dismissed: dismissedAt != null })),
    }));
  }
}
