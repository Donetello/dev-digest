import { and, asc, count, desc, eq, gte, isNotNull, lt, max, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type { AgentRef, Count, HistoryRun, Period, RunFact } from './domain.js';
import type { PerformanceRepo } from './ports.js';

/** Runs that ended. `is distinct from` keeps old rows without a status. */
function endedRuns(workspaceId: string, agentId?: string): SQL | undefined {
  return and(
    eq(t.agentRuns.workspaceId, workspaceId),
    sql`${t.agentRuns.status} is distinct from 'running'`,
    agentId === undefined ? undefined : eq(t.agentRuns.agentId, agentId),
  );
}

/** The one place that decides which runs a period holds. */
function runsOf(workspaceId: string, period: Period, agentId?: string): SQL | undefined {
  return and(
    endedRuns(workspaceId, agentId),
    gte(t.agentRuns.ranAt, period.from),
    period.to === null ? undefined : lt(t.agentRuns.ranAt, period.to),
  );
}

export class PerformanceRepository implements PerformanceRepo {
  constructor(private readonly db: Db) {}

  async agents(workspaceId: string): Promise<AgentRef[]> {
    return this.db
      .select({ id: t.agents.id, name: t.agents.name })
      .from(t.agents)
      .where(eq(t.agents.workspaceId, workspaceId))
      .orderBy(asc(t.agents.createdAt), asc(t.agents.id));
  }

  async runs(workspaceId: string, period: Period, agentId?: string): Promise<RunFact[]> {
    // Grouped before the join, so a run stays one row whatever it found.
    const decisions = this.db
      .select({
        runId: t.reviews.runId,
        findings: count(t.findings.id).as('findings'),
        accepted: count(t.findings.acceptedAt).as('accepted'),
        dismissed: count(t.findings.dismissedAt).as('dismissed'),
      })
      .from(t.reviews)
      .innerJoin(t.findings, eq(t.findings.reviewId, t.reviews.id))
      .where(and(eq(t.reviews.workspaceId, workspaceId), isNotNull(t.reviews.runId)))
      .groupBy(t.reviews.runId)
      .as('decisions');
    const rows = await this.db
      .select({
        agentId: t.agentRuns.agentId,
        agentName: t.agentRuns.agentName,
        model: t.agentRuns.model,
        ranAt: t.agentRuns.ranAt,
        status: t.agentRuns.status,
        source: t.agentRuns.source,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        costSource: t.agentRuns.costSource,
        findings: decisions.findings,
        accepted: decisions.accepted,
        dismissed: decisions.dismissed,
      })
      .from(t.agentRuns)
      .leftJoin(decisions, eq(decisions.runId, t.agentRuns.id))
      .where(runsOf(workspaceId, period, agentId))
      // A sum of floats depends on the order: without one, Stats and the dashboard differ in the last digit.
      .orderBy(asc(t.agentRuns.ranAt), asc(t.agentRuns.id));
    return rows.map((r) => ({
      ...r,
      findings: r.findings ?? 0,
      accepted: r.accepted ?? 0,
      dismissed: r.dismissed ?? 0,
    }));
  }

  async latestRunAt(workspaceId: string, agentId?: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ at: max(t.agentRuns.ranAt) })
      .from(t.agentRuns)
      .where(endedRuns(workspaceId, agentId));
    return row?.at ?? null;
  }

  async findingCounts(
    workspaceId: string,
    period: Period,
    agentId: string,
  ): Promise<{ bySeverity: Count[]; byCategory: Count[] }> {
    const by = (column: typeof t.findings.severity | typeof t.findings.category) =>
      this.db
        .select({ key: column, count: count() })
        .from(t.findings)
        .innerJoin(t.reviews, eq(t.findings.reviewId, t.reviews.id))
        .innerJoin(t.agentRuns, eq(t.reviews.runId, t.agentRuns.id))
        .where(runsOf(workspaceId, period, agentId))
        .groupBy(column)
        .orderBy(desc(count()), asc(column));
    const [bySeverity, byCategory] = await Promise.all([by(t.findings.severity), by(t.findings.category)]);
    return { bySeverity, byCategory };
  }

  async history(workspaceId: string, period: Period, agentId: string, limit: number): Promise<HistoryRun[]> {
    const rows = await this.db
      .select({
        id: t.agentRuns.id,
        model: t.agentRuns.model,
        ranAt: t.agentRuns.ranAt,
        status: t.agentRuns.status,
        source: t.agentRuns.source,
        durationMs: t.agentRuns.durationMs,
        costUsd: t.agentRuns.costUsd,
        costSource: t.agentRuns.costSource,
        tokensIn: t.agentRuns.tokensIn,
        tokensOut: t.agentRuns.tokensOut,
        findings: t.agentRuns.findingsCount,
        repoId: t.pullRequests.repoId,
        pullNumber: t.pullRequests.number,
        ciNumber: t.ciRuns.prNumber,
        githubUrl: t.ciRuns.githubUrl,
      })
      .from(t.agentRuns)
      .leftJoin(t.pullRequests, eq(t.pullRequests.id, t.agentRuns.prId))
      .leftJoin(t.ciRuns, eq(t.ciRuns.agentRunId, t.agentRuns.id))
      .where(runsOf(workspaceId, period, agentId))
      .orderBy(desc(t.agentRuns.ranAt), desc(t.agentRuns.id))
      .limit(limit);
    return rows.map(({ pullNumber, ciNumber, ...r }) => ({ ...r, prNumber: pullNumber ?? ciNumber }));
  }
}
