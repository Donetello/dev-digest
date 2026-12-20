/* helpers — pure number and run helpers shared by every eval screen (metric cards, dashboards,
   Run eval dialog). The server owns the metric definitions; these only format what it returns. */
import type { EvalRun } from "@devdigest/shared";

/** A 0-1 ratio as a whole percent, or null when it is unknown. */
export function wholePercent(v: number | null | undefined): number | null {
  return v == null ? null : Math.round(v * 100);
}

/** "82%"; an unknown value is "—", never 0. */
export function formatPct(v: number | null | undefined): string {
  const p = wholePercent(v);
  return p == null ? "—" : `${p}%`;
}

/** Difference of two ratios in whole points (next - prev); null when either is unknown. */
export function deltaPt(prev: number | null | undefined, next: number | null | undefined): number | null {
  const a = wholePercent(prev);
  const b = wholePercent(next);
  return a == null || b == null ? null : b - a;
}

/** Done full runs, newest first. */
function doneFull(runs: readonly EvalRun[] | null | undefined): EvalRun[] {
  return (runs ?? [])
    .filter((r) => r.scope === "full" && r.status === "done")
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
}

export function latestDoneFull(runs: readonly EvalRun[] | null | undefined): EvalRun | null {
  return doneFull(runs)[0] ?? null;
}

export function previousDoneFull(runs: readonly EvalRun[] | null | undefined): EvalRun | null {
  return doneFull(runs)[1] ?? null;
}

export type CostEstimate = { kind: "value"; usd: number } | { kind: "none" } | { kind: "model_changed" };

/**
 * The cost of a run to come: the last done full run's cost per case trial, times cases x trials.
 * `none` without such a run or when its cost is unknown; `model_changed` when the agent's model is
 * not the one that run used.
 */
export function estimateCost(input: {
  lastDone: EvalRun | null;
  agentModel: string | null | undefined;
  cases: number;
  trials: number;
}): CostEstimate {
  const { lastDone, agentModel, cases, trials } = input;
  if (!lastDone || lastDone.cost_usd == null || lastDone.case_trials_total <= 0) return { kind: "none" };
  if (agentModel != null && lastDone.model !== agentModel) return { kind: "model_changed" };
  return { kind: "value", usd: (lastDone.cost_usd / lastDone.case_trials_total) * cases * trials };
}

const START_ERROR_CODES: readonly string[] = ["no_cases", "too_many_cases", "llm_key_missing", "eval_run_in_progress"];

/** Whether a start error has its own text ("runDialog.errors.<code>"); anything else is "other". */
export function hasOwnStartErrorText(code: string): boolean {
  return START_ERROR_CODES.includes(code);
}

/** "2026-05-29 09:14" in the viewer's time zone; the raw string when it does not parse. */
export function formatRunTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "$0.60" (two decimals); "—" when unknown. */
export function formatUsd(v: number | null | undefined): string {
  return v == null ? "—" : `$${v.toFixed(2)}`;
}
