import { and, asc, desc, eq, exists, inArray, lte, sql } from 'drizzle-orm';
import type { Severity } from '@devdigest/shared';
import type { DbOrTx } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { TotalledRun } from './domain/totals.js';
import type { StoredAgentRun, StoredFinding, StoredMultiRun } from './domain/view.js';
import type {
  AgentEstimateRun,
  ListedMultiRun,
  LockedPull,
  MultiAgentRepo,
  NewMultiRun,
} from './ports.js';

/** The reads and writes of one start, inside the transaction that holds the PR row. */
function lockedPull(tx: DbOrTx, prId: string): LockedPull {
  return {
    async runningRunId() {
      const [row] = await tx
        .select({ id: t.multiAgentRuns.id })
        .from(t.multiAgentRuns)
        .innerJoin(t.agentRuns, eq(t.agentRuns.multiAgentRunId, t.multiAgentRuns.id))
        .where(and(eq(t.multiAgentRuns.prId, prId), eq(t.agentRuns.status, 'running')))
        .limit(1);
      return row?.id ?? null;
    },
    async createRun({ workspaceId, headSha, startedAt, agents }: NewMultiRun) {
      const [parent] = await tx
        .insert(t.multiAgentRuns)
        .values({ workspaceId, prId, headSha, ranAt: startedAt })
        .returning({ id: t.multiAgentRuns.id });
      const rows = await tx
        .insert(t.agentRuns)
        .values(
          agents.map((agent, index) => ({
            workspaceId,
            prId,
            multiAgentRunId: parent!.id,
            agentId: agent.id,
            agentName: agent.name,
            provider: agent.provider,
            model: agent.model,
            status: 'running',
            source: 'local' as const,
            // One millisecond apart: `ran_at` keeps the order of the columns.
            ranAt: new Date(startedAt.getTime() + index),
          })),
        )
        .returning({ id: t.agentRuns.id, ranAt: t.agentRuns.ranAt });
      // `RETURNING` promises no order.
      rows.sort((a, b) => a.ranAt.getTime() - b.ranAt.getTime());
      return { id: parent!.id, runIds: rows.map((r) => r.id) };
    },
  };
}

/** Persistence of the multi-agent review; it reads the tables of agents and runs itself. */
export class MultiAgentRepository implements MultiAgentRepo {
  constructor(private db: DbOrTx) {}

  async agentIds(workspaceId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: t.agents.id })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.agents.createdAt), asc(t.agents.id));
    return rows.map((r) => r.id);
  }

  async recentRuns(workspaceId: string, perAgent: number): Promise<AgentEstimateRun[]> {
    const ranked = this.db
      .select({
        agentId: t.agents.id,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        position:
          sql<number>`row_number() over (partition by ${t.agentRuns.agentId} order by ${t.agentRuns.ranAt} desc)`.as(
            'position',
          ),
      })
      .from(t.agentRuns)
      .innerJoin(
        t.agents,
        and(
          eq(t.agents.id, t.agentRuns.agentId),
          eq(t.agents.provider, t.agentRuns.provider),
          eq(t.agents.model, t.agentRuns.model),
        ),
      )
      .where(
        and(
          eq(t.agents.workspaceId, workspaceId),
          eq(t.agentRuns.workspaceId, workspaceId),
          eq(t.agentRuns.status, 'done'),
          eq(t.agentRuns.source, 'local'),
        ),
      )
      .as('ranked');

    return this.db
      .select({ agentId: ranked.agentId, durationMs: ranked.durationMs, costUsd: ranked.costUsd })
      .from(ranked)
      .where(lte(ranked.position, perAgent));
  }

  async withLockedPull<T>(
    workspaceId: string,
    prId: string,
    fn: (pull: LockedPull) => Promise<T>,
  ): Promise<T | undefined> {
    return this.db.transaction(async (tx) => {
      const [pull] = await tx
        .select({ id: t.pullRequests.id })
        .from(t.pullRequests)
        .where(and(eq(t.pullRequests.id, prId), eq(t.pullRequests.workspaceId, workspaceId)))
        .for('update');
      if (!pull) return undefined;
      return fn(lockedPull(tx, prId));
    });
  }

  async runStates(workspaceId: string, multiRunId: string): Promise<TotalledRun[]> {
    return this.db
      .select({
        status: t.agentRuns.status,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
      })
      .from(t.agentRuns)
      .where(
        and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.multiAgentRunId, multiRunId)),
      );
  }

  async runIds(workspaceId: string, multiRunId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: t.agentRuns.id })
      .from(t.agentRuns)
      .where(
        and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.multiAgentRunId, multiRunId)),
      );
    return rows.map((r) => r.id);
  }

  async findRun(workspaceId: string, multiRunId: string): Promise<StoredMultiRun | undefined> {
    const [parent] = await this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        prNumber: t.pullRequests.number,
        ranAt: t.multiAgentRuns.ranAt,
        headSha: t.multiAgentRuns.headSha,
        prHeadSha: t.pullRequests.headSha,
      })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(
        and(eq(t.multiAgentRuns.id, multiRunId), eq(t.multiAgentRuns.workspaceId, workspaceId)),
      );
    if (!parent) return undefined;

    const runs = await this.db
      .select({ run: t.agentRuns, currentName: t.agents.name })
      .from(t.agentRuns)
      .leftJoin(t.agents, eq(t.agents.id, t.agentRuns.agentId))
      .where(
        and(eq(t.agentRuns.workspaceId, workspaceId), eq(t.agentRuns.multiAgentRunId, multiRunId)),
      )
      .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
    const reviews = await this.newestReviews(
      workspaceId,
      runs.map((r) => r.run.id),
    );

    return {
      ...parent,
      runs: runs.map(({ run, currentName }): StoredAgentRun => ({
        runId: run.id,
        agentId: run.agentId,
        agentName: run.agentName ?? currentName ?? null,
        provider: run.provider,
        model: run.model,
        status: run.status,
        durationMs: run.durationMs,
        costUsd: run.costUsd,
        error: run.error,
        grounding: run.grounding,
        score: run.score,
        review: reviews.get(run.id) ?? null,
      })),
    };
  }

  /** The newest review of each run with its findings, in three queries whatever the sizes are. */
  private async newestReviews(
    workspaceId: string,
    runIds: string[],
  ): Promise<Map<string, NonNullable<StoredAgentRun['review']>>> {
    const out = new Map<string, NonNullable<StoredAgentRun['review']>>();
    if (runIds.length === 0) return out;
    const reviews = await this.db
      .select({
        id: t.reviews.id,
        runId: t.reviews.runId,
        verdict: t.reviews.verdict,
        summary: t.reviews.summary,
      })
      .from(t.reviews)
      .where(and(eq(t.reviews.workspaceId, workspaceId), inArray(t.reviews.runId, runIds)))
      .orderBy(desc(t.reviews.createdAt));
    const byReview = new Map<string, StoredFinding[]>();
    for (const review of reviews) {
      if (out.has(review.runId!)) continue;
      const findings: StoredFinding[] = [];
      byReview.set(review.id, findings);
      out.set(review.runId!, { verdict: review.verdict, summary: review.summary, findings });
    }
    if (byReview.size === 0) return out;

    const rows = await this.db
      .select()
      .from(t.findings)
      .where(inArray(t.findings.reviewId, [...byReview.keys()]))
      .orderBy(asc(t.findings.id));
    const learned = await this.learnedIds(
      workspaceId,
      rows.map((f) => f.id),
    );
    for (const row of rows) {
      byReview.get(row.reviewId)!.push({
        id: row.id,
        reviewId: row.reviewId,
        severity: row.severity as Severity,
        category: row.category,
        title: row.title,
        file: row.file,
        startLine: row.startLine,
        endLine: row.endLine,
        rationale: row.rationale,
        suggestion: row.suggestion,
        confidence: row.confidence,
        kind: row.kind,
        acceptedAt: row.acceptedAt,
        dismissedAt: row.dismissedAt,
        learned: learned.has(row.id),
      });
    }
    return out;
  }

  /** Which of these findings have a learning; a learning names its finding in `sources`. */
  private async learnedIds(workspaceId: string, findingIds: string[]): Promise<Set<string>> {
    if (findingIds.length === 0) return new Set();
    const findingId = sql<string>`${t.memory.sources}->0->>'finding_id'`;
    const rows = await this.db
      .select({ findingId })
      .from(t.memory)
      .where(
        and(
          eq(t.memory.workspaceId, workspaceId),
          eq(t.memory.kind, 'learning'),
          inArray(findingId, findingIds),
        ),
      );
    return new Set(rows.map((r) => r.findingId));
  }

  async hasRepo(workspaceId: string, repoId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: t.repos.id })
      .from(t.repos)
      .where(and(eq(t.repos.id, repoId), eq(t.repos.workspaceId, workspaceId)));
    return row !== undefined;
  }

  async listRuns(
    workspaceId: string,
    repoId: string,
    { prId, limit }: { prId?: string; limit: number },
  ): Promise<ListedMultiRun[]> {
    const parents = await this.db
      .select({
        id: t.multiAgentRuns.id,
        prId: t.multiAgentRuns.prId,
        prNumber: t.pullRequests.number,
        ranAt: t.multiAgentRuns.ranAt,
      })
      .from(t.multiAgentRuns)
      .innerJoin(t.pullRequests, eq(t.pullRequests.id, t.multiAgentRuns.prId))
      .where(
        and(
          eq(t.multiAgentRuns.workspaceId, workspaceId),
          eq(t.pullRequests.repoId, repoId),
          prId ? eq(t.multiAgentRuns.prId, prId) : undefined,
          exists(
            this.db
              .select({ one: sql`1` })
              .from(t.agentRuns)
              .where(eq(t.agentRuns.multiAgentRunId, t.multiAgentRuns.id)),
          ),
        ),
      )
      .orderBy(desc(t.multiAgentRuns.ranAt), desc(t.multiAgentRuns.id))
      .limit(limit);
    if (parents.length === 0) return [];

    const runs = await this.db
      .select({
        parentId: t.agentRuns.multiAgentRunId,
        status: t.agentRuns.status,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
      })
      .from(t.agentRuns)
      .where(
        and(
          eq(t.agentRuns.workspaceId, workspaceId),
          inArray(
            t.agentRuns.multiAgentRunId,
            parents.map((p) => p.id),
          ),
        ),
      );
    return parents.map((parent) => ({
      ...parent,
      runs: runs.filter((r) => r.parentId === parent.id),
    }));
  }
}
