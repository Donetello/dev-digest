/* helpers — sorting of the agent table and the parts of a cost donut. */
import type { AgentPerfRow, PerfCostSegment } from "@devdigest/shared";
import { decidedOf } from "@/components/performance";

export const SORT_KEYS = ["agent", "runs", "avgCost", "avgDuration", "accept", "lastRun"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export interface Sort {
  key: SortKey;
  desc: boolean;
}

const VALUE: Record<Exclude<SortKey, "agent">, (a: AgentPerfRow) => number | null> = {
  runs: (a) => a.runs,
  avgCost: (a) => a.avg_cost_usd,
  avgDuration: (a) => a.avg_duration_ms,
  accept: (a) => a.accept_rate,
  lastRun: (a) => (a.last_run_at === null ? null : Date.parse(a.last_run_at)),
};

const byName = (a: AgentPerfRow, b: AgentPerfRow) => (a.agent_name ?? "").localeCompare(b.agent_name ?? "");

/**
 * Rows without the value stay last in both directions. By accept rate there are three groups that never mix:
 * enough decisions, a small sample, no decisions. Only the first is ranked by its rate; a small sample goes by
 * the number of decisions, so 1 of 1 cannot lead 5 of 8 as "100%".
 */
export function sortAgents(agents: readonly AgentPerfRow[], { key, desc }: Sort): AgentPerfRow[] {
  const sign = desc ? -1 : 1;
  if (key === "agent") return [...agents].sort((a, b) => sign * byName(a, b));
  const value = VALUE[key];
  const group = (a: AgentPerfRow) => (value(a) === null ? 2 : key === "accept" && a.small_sample ? 1 : 0);
  return [...agents].sort(
    (a, b) =>
      group(a) - group(b) ||
      (group(a) === 0 ? sign * ((value(a) ?? 0) - (value(b) ?? 0)) : 0) ||
      decidedOf(b) - decidedOf(a) ||
      b.runs - a.runs ||
      byName(a, b),
  );
}

/** Most colors a reader can tell apart; the rest of the parts share one gray "Other". */
export const MAX_COLORS = 8;

export interface DonutPart {
  key: string;
  label: string | null;
  cost: number;
  source: PerfCostSegment["source"];
  /** Index of the color; null for "Other". */
  color: number | null;
}

/** Never equal to a key of the server: those are ids, model names or `other:<name>`. */
export const OTHER = "folded";

/** `order` is the fixed order of all entities: it gives each its color, whatever the costs are. */
export function donutParts(segments: readonly PerfCostSegment[], order: readonly string[]): DonutPart[] {
  const used = order.filter((key) => segments.some((x) => x.key === key));
  // With more than eight parts the cheapest ones are folded, so the big ones keep a color.
  const kept = new Set(
    segments.length <= MAX_COLORS ? used : segments.slice(0, MAX_COLORS - 1).map((x) => x.key),
  );
  const colored = used.filter((key) => kept.has(key));
  const parts: DonutPart[] = segments
    .filter((x) => kept.has(x.key))
    .map((x) => ({ key: x.key, label: x.label, cost: x.cost_usd, source: x.source, color: colored.indexOf(x.key) }));
  const rest = segments.filter((x) => !kept.has(x.key));
  if (rest.length > 0) {
    const [first] = rest;
    parts.push({
      key: OTHER,
      label: null,
      cost: rest.reduce((sum, x) => sum + x.cost_usd, 0),
      source: rest.every((x) => x.source === first!.source) ? first!.source : "mixed",
      color: null,
    });
  }
  return parts;
}
