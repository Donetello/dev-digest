/**
 * The numbers of the Stats tab and of Agent Performance. Both screens get them from `totalsOf`,
 * so an agent has the same runs, costs and accept rate on both (SPEC-06).
 */

/** Decisions an agent needs before its accept rate is ranked. */
export const MIN_DECISIONS = 10;
export const TREND_PARTS = 12;
export const HISTORY_LIMIT = 20;

/** `from` inclusive, `to` exclusive; null means until now. */
export interface Period {
  from: Date;
  to: Date | null;
}

/** One stored run that ended, with the decisions on its findings. */
export interface RunFact {
  agentId: string | null;
  /** The name at the start of the run; null for old runs. */
  agentName: string | null;
  model: string | null;
  ranAt: Date;
  status: string | null;
  source: 'local' | 'ci';
  durationMs: number | null;
  costUsd: number | null;
  /** Null without a cost and for runs that predate the column. */
  costSource: 'billed' | 'estimate' | null;
  findings: number;
  accepted: number;
  dismissed: number;
}

export interface AgentRef {
  id: string;
  name: string;
}

export interface Totals {
  runs: number;
  failed: number;
  cancelled: number;
  ci: number;
  totalCostUsd: number | null;
  billedCostUsd: number;
  runsWithCost: number;
  runsBilled: number;
  avgCostUsd: number | null;
  avgDurationMs: number | null;
  findings: number;
  accepted: number;
  dismissed: number;
  acceptRate: number | null;
  smallSample: boolean;
  lastRunAt: Date | null;
}

export interface AgentRow extends Totals {
  key: string;
  agentId: string | null;
  agentName: string | null;
}

export interface CostSegment {
  key: string;
  label: string | null;
  costUsd: number;
  /** `mixed`: some of its runs were billed, the others estimated. */
  source: 'billed' | 'estimate' | 'mixed';
}

export interface MostActive {
  agentId: string | null;
  agentName: string | null;
  runs: number;
  tiedWith: number;
}

export interface Performance {
  period: Period;
  totals: Totals;
  previousCostUsd: number | null;
  runsTrend: number[];
  mostActive: MostActive | null;
  agents: AgentRow[];
  costByAgent: CostSegment[];
  costByModel: CostSegment[];
  latestRunAt: Date | null;
}

export interface Count {
  key: string;
  count: number;
}

export interface HistoryRun extends Omit<RunFact, 'agentId' | 'agentName' | 'findings' | 'accepted' | 'dismissed'> {
  id: string;
  tokensIn: number | null;
  tokensOut: number | null;
  findings: number | null;
  repoId: string | null;
  prNumber: number | null;
  githubUrl: string | null;
}

export interface AgentStatsView {
  period: Period;
  totals: Totals;
  latestRunAt: Date | null;
  bySeverity: Count[];
  byCategory: Count[];
  history: HistoryRun[];
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => (values.length === 0 ? null : sum(values) / values.length);

export function totalsOf(runs: readonly RunFact[]): Totals {
  const priced = runs.filter((r) => r.costUsd !== null);
  const billed = priced.filter((r) => r.costSource === 'billed');
  const costs = priced.map((r) => r.costUsd!);
  // A run that failed at once is not a fast one, so only finished reviews are timed.
  const durations = runs.filter((r) => r.status === 'done' && r.durationMs !== null).map((r) => r.durationMs!);
  const accepted = sum(runs.map((r) => r.accepted));
  const dismissed = sum(runs.map((r) => r.dismissed));
  const decided = accepted + dismissed;
  return {
    runs: runs.length,
    failed: runs.filter((r) => r.status === 'failed').length,
    cancelled: runs.filter((r) => r.status === 'cancelled').length,
    ci: runs.filter((r) => r.source === 'ci').length,
    totalCostUsd: costs.length === 0 ? null : sum(costs),
    billedCostUsd: sum(billed.map((r) => r.costUsd!)),
    runsWithCost: priced.length,
    runsBilled: billed.length,
    avgCostUsd: mean(costs),
    avgDurationMs: mean(durations),
    findings: sum(runs.map((r) => r.findings)),
    accepted,
    dismissed,
    acceptRate: decided === 0 ? null : accepted / decided,
    smallSample: decided > 0 && decided < MIN_DECISIONS,
    lastRunAt: runs.reduce<Date | null>((last, r) => (last === null || r.ranAt > last ? r.ranAt : last), null),
  };
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Every agent, also without runs, in the given order; then those that ran in the period but are not in the workspace. */
function agentRows(agents: readonly AgentRef[], runs: readonly RunFact[]): AgentRow[] {
  const known = new Set(agents.map((a) => a.id));
  const isKnown = (r: RunFact) => r.agentId !== null && known.has(r.agentId);
  const byAgent = groupBy(runs.filter(isKnown), (r) => r.agentId!);
  const byName = groupBy(
    runs.filter((r) => !isKnown(r)),
    (r) => (r.agentName === null ? 'other' : `other:${r.agentName}`),
  );
  return [
    ...agents.map((a) => ({ key: a.id, agentId: a.id, agentName: a.name, ...totalsOf(byAgent.get(a.id) ?? []) })),
    ...[...byName].map(([key, group]) => ({ key, agentId: null, agentName: group[0]!.agentName, ...totalsOf(group) })),
  ];
}

/** Most runs in the period; on a tie the latest run decides, and the tie is reported. */
function mostActiveOf(rows: readonly AgentRow[]): MostActive | null {
  const ran = rows.filter((r) => r.runs > 0);
  if (ran.length === 0) return null;
  const top = ran.reduce((best, r) =>
    r.runs > best.runs || (r.runs === best.runs && r.lastRunAt! > best.lastRunAt!) ? r : best,
  );
  return {
    agentId: top.agentId,
    agentName: top.agentName,
    runs: top.runs,
    tiedWith: ran.filter((r) => r.runs === top.runs).length - 1,
  };
}

function costSegments(parts: { key: string; label: string | null; totals: Totals }[]): CostSegment[] {
  return parts
    .flatMap(({ key, label, totals }): CostSegment[] => {
      if (totals.totalCostUsd === null) return [];
      const source =
        totals.runsBilled === 0 ? 'estimate' : totals.runsBilled === totals.runsWithCost ? 'billed' : 'mixed';
      return [{ key, label, costUsd: totals.totalCostUsd, source }];
    })
    .sort((a, b) => b.costUsd - a.costUsd);
}

/** A chosen end can lie in the future: days that have not come are no part of the length. */
function endOf(period: Period, now: Date): number {
  return Math.min(period.to?.getTime() ?? now.getTime(), now.getTime());
}

/** The equally long period right before. */
export function previousPeriod(period: Period, now: Date): Period {
  const length = Math.max(endOf(period, now) - period.from.getTime(), 0);
  return { from: new Date(period.from.getTime() - length), to: period.from };
}

function trendOf(runs: readonly RunFact[], period: Period, now: Date): number[] {
  const start = period.from.getTime();
  const end = endOf(period, now);
  const parts = new Array<number>(TREND_PARTS).fill(0);
  for (const run of runs) {
    const at = Math.floor(((run.ranAt.getTime() - start) / Math.max(end - start, 1)) * TREND_PARTS);
    parts[Math.min(Math.max(at, 0), TREND_PARTS - 1)]! += 1;
  }
  return parts;
}

export function performanceOf(input: {
  period: Period;
  now: Date;
  agents: readonly AgentRef[];
  runs: readonly RunFact[];
  previousRuns: readonly RunFact[];
  latestRunAt: Date | null;
}): Performance {
  const { period, now, runs } = input;
  const agents = agentRows(input.agents, runs);
  const byModel = groupBy(runs, (r) => r.model ?? '');
  return {
    period,
    totals: totalsOf(runs),
    previousCostUsd: totalsOf(input.previousRuns).totalCostUsd,
    runsTrend: trendOf(runs, period, now),
    mostActive: mostActiveOf(agents),
    agents,
    costByAgent: costSegments(agents.map((a) => ({ key: a.key, label: a.agentName, totals: a }))),
    costByModel: costSegments(
      [...byModel].map(([model, group]) => ({
        key: model || 'unknown',
        label: model || null,
        totals: totalsOf(group),
      })),
    ),
    latestRunAt: input.latestRunAt,
  };
}
