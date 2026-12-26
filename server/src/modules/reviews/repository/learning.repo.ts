import { and, asc, eq, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../../db/client.js';
import * as t from '../../../db/schema.js';
import type { LearnableFinding, Learning } from '../domain.js';
import type { LearningRepo } from '../ports.js';

/** Data access of the Learn use case: one finding with its context, and the `memory` table. */
export class LearningRepository implements LearningRepo {
  constructor(private db: DbOrTx) {}

  async findFinding(workspaceId: string, findingId: string): Promise<LearnableFinding | undefined> {
    const [row] = await this.db
      .select({
        finding: t.findings,
        prNumber: t.pullRequests.number,
        repoId: t.pullRequests.repoId,
        runAgentName: t.agentRuns.agentName,
        currentAgentName: t.agents.name,
      })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.reviews.prId))
      .leftJoin(t.agentRuns, eq(t.agentRuns.id, t.reviews.runId))
      .leftJoin(t.agents, eq(t.agents.id, t.reviews.agentId))
      .where(and(eq(t.findings.id, findingId), eq(t.pullRequests.workspaceId, workspaceId)));
    if (!row) return undefined;
    const { finding } = row;
    return {
      id: finding.id,
      reviewId: finding.reviewId,
      severity: finding.severity,
      category: finding.category,
      title: finding.title,
      file: finding.file,
      startLine: finding.startLine,
      endLine: finding.endLine,
      rationale: finding.rationale,
      suggestion: finding.suggestion,
      confidence: finding.confidence,
      kind: finding.kind,
      trifectaComponents: finding.trifectaComponents,
      acceptedAt: finding.acceptedAt,
      dismissedAt: finding.dismissedAt,
      prNumber: row.prNumber,
      repoId: row.repoId,
      agentName: row.runAgentName ?? row.currentAgentName ?? null,
    };
  }

  async learningIdOf(workspaceId: string, findingId: string): Promise<string | undefined> {
    const [row] = await this.db
      .select({ id: t.memory.id })
      .from(t.memory)
      .where(
        and(
          eq(t.memory.workspaceId, workspaceId),
          eq(t.memory.kind, 'learning'),
          sql`${t.memory.sources}->0->>'finding_id' = ${findingId}`,
        ),
      )
      .orderBy(asc(t.memory.createdAt))
      .limit(1);
    return row?.id;
  }

  async insert(workspaceId: string, repoId: string, learning: Learning): Promise<string> {
    const [row] = await this.db
      .insert(t.memory)
      .values({
        workspaceId,
        repoId,
        scope: 'repo',
        kind: 'learning',
        content: learning.content,
        confidence: learning.confidence,
        sources: [learning.source],
      })
      .returning({ id: t.memory.id });
    return row!.id;
  }
}
