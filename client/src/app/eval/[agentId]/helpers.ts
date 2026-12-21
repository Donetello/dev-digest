/* helpers — pure derivations of the per-agent dashboard: period, dataset boundaries of the trend, the dip
   banner (AC-66) and the Compare gate (AC-68). */
import type { EvalRun } from "@devdigest/shared";
import { deltaPt } from "@/components/eval/helpers";

export const PERIODS = ["7d", "30d", "90d", "all"] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = "30d";

/** The `?period=` value, or the default for a missing or unknown one. */
export function resolvePeriod(raw: string | null | undefined): Period {
  return (PERIODS as readonly string[]).includes(raw ?? "") ? (raw as Period) : DEFAULT_PERIOD;
}

const DAY_MS = 86_400_000;

/** ISO start of the period, or null for "all time". */
export function periodSince(period: Period, now: Date): string | null {
  if (period === "all") return null;
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

/** Done full runs, oldest first (the order of the trend and the sparklines). */
export function doneFullOldestFirst(runs: readonly EvalRun[] | null | undefined): EvalRun[] {
  return (runs ?? [])
    .filter((r) => r.scope === "full" && r.status === "done")
    .sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
}

/** Between neighbouring points whose dataset versions differ: the later point's index and its dataset version (AC-65). */
export function datasetBoundaries(
  points: readonly { dataset_version: number }[],
): { index: number; dataset_version: number }[] {
  const out: { index: number; dataset_version: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.dataset_version !== points[i - 1]!.dataset_version) {
      out.push({ index: i, dataset_version: points[i]!.dataset_version });
    }
  }
  return out;
}

export type BannerMetric = "recall" | "precision" | "citation";
export interface DipBanner {
  dataset: number;
  drops: { metric: BannerMetric; points: number }[];
  rises: BannerMetric[];
}

const BANNER_METRICS: readonly { key: "recall" | "precision" | "grounding_pass_rate"; metric: BannerMetric }[] = [
  { key: "recall", metric: "recall" },
  { key: "precision", metric: "precision" },
  { key: "grounding_pass_rate", metric: "citation" },
];

/**
 * The warning of AC-66: only when both runs used the same dataset version and a metric dropped by at least
 * one whole point; it names every drop and every rise (of at least one point). Null otherwise.
 */
export function dipBanner(latest: EvalRun | null, previous: EvalRun | null): DipBanner | null {
  if (!latest || !previous || latest.dataset_version !== previous.dataset_version) return null;
  const drops: DipBanner["drops"] = [];
  const rises: BannerMetric[] = [];
  for (const { key, metric } of BANNER_METRICS) {
    const d = deltaPt(previous[key], latest[key]);
    if (d == null) continue;
    if (d <= -1) drops.push({ metric, points: -d });
    else if (d >= 1) rises.push(metric);
  }
  return drops.length > 0 ? { dataset: latest.dataset_version, drops, rises } : null;
}

/** Compare is possible with exactly two selected runs that are both done (AC-68). */
export function canCompare(selected: readonly EvalRun[]): boolean {
  return selected.length === 2 && selected.every((r) => r.status === "done");
}
