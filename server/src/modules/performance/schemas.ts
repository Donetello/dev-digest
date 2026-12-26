import { z } from 'zod';
import { AgentPerf, AgentStats, type PerfTotals } from '@devdigest/shared';
import { MIN_DECISIONS, type AgentStatsView, type Performance, type Period, type Totals } from './domain.js';

export { AgentPerf, AgentStats };

const Instant = z
  .string()
  .datetime({ offset: true })
  .transform((s) => new Date(s));

/** Older than any run; far earlier dates would leave the range of the database. */
const EARLIEST = new Date('1999-12-31T00:00:00Z');

/** `from` inclusive, `to` exclusive; without `to` the period ends now. */
export const PeriodQuery = z
  .object({ from: Instant, to: Instant.optional() })
  .refine((q) => q.from >= EARLIEST, { message: '`from` is before the year 2000', path: ['from'] })
  .refine((q) => q.to === undefined || q.from < q.to, { message: '`from` must be before `to`', path: ['to'] });

export function toPeriod(query: z.output<typeof PeriodQuery>): Period {
  return { from: query.from, to: query.to ?? null };
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
const toPeriodDto = (p: Period) => ({ from: p.from.toISOString(), to: iso(p.to) });

function toTotalsDto(x: Totals): PerfTotals {
  return {
    runs: x.runs,
    failed: x.failed,
    cancelled: x.cancelled,
    ci: x.ci,
    total_cost_usd: x.totalCostUsd,
    billed_cost_usd: x.billedCostUsd,
    runs_with_cost: x.runsWithCost,
    runs_billed: x.runsBilled,
    avg_cost_usd: x.avgCostUsd,
    avg_duration_ms: x.avgDurationMs,
    findings: x.findings,
    accepted: x.accepted,
    dismissed: x.dismissed,
    accept_rate: x.acceptRate,
    small_sample: x.smallSample,
    last_run_at: iso(x.lastRunAt),
  };
}

export function toPerformanceDto(p: Performance): AgentPerf {
  const segment = (s: Performance['costByAgent'][number]) => ({ key: s.key, label: s.label, cost_usd: s.costUsd, source: s.source });
  return {
    period: toPeriodDto(p.period),
    min_decisions: MIN_DECISIONS,
    totals: toTotalsDto(p.totals),
    previous_cost_usd: p.previousCostUsd,
    runs_trend: p.runsTrend,
    most_active: p.mostActive && {
      agent_id: p.mostActive.agentId,
      agent_name: p.mostActive.agentName,
      runs: p.mostActive.runs,
      tied_with: p.mostActive.tiedWith,
    },
    agents: p.agents.map((a) => ({
      key: a.key,
      agent_id: a.agentId,
      agent_name: a.agentName,
      ...toTotalsDto(a),
    })),
    cost_by_agent: p.costByAgent.map(segment),
    cost_by_model: p.costByModel.map(segment),
    latest_run_at: iso(p.latestRunAt),
  };
}

export function toStatsDto(v: AgentStatsView): AgentStats {
  return {
    period: toPeriodDto(v.period),
    min_decisions: MIN_DECISIONS,
    totals: toTotalsDto(v.totals),
    latest_run_at: iso(v.latestRunAt),
    findings_by_severity: v.bySeverity,
    findings_by_category: v.byCategory,
    history: v.history.map((r) => ({
      id: r.id,
      ran_at: r.ranAt.toISOString(),
      status: r.status,
      source: r.source,
      model: r.model,
      duration_ms: r.durationMs,
      tokens_in: r.tokensIn,
      tokens_out: r.tokensOut,
      cost_usd: r.costUsd,
      cost_source: r.costUsd === null ? null : (r.costSource ?? 'estimate'),
      findings: r.findings,
      repo_id: r.repoId,
      pr_number: r.prNumber,
      github_url: r.githubUrl,
    })),
  };
}
