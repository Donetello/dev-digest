/* EvalsPanel/helpers — pure derivations of the Evals tab: which run is running, case row texts, counts. */
import type { EvalCase, EvalRun } from "@devdigest/shared";

/** Newest full run of any status (by start time). */
export function latestFullRun(runs: readonly EvalRun[] | null | undefined): EvalRun | null {
  return (
    (runs ?? [])
      .filter((r) => r.scope === "full")
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0] ?? null
  );
}

/** The full run that is running now, if any. */
export function runningFullRun(runs: readonly EvalRun[] | null | undefined): EvalRun | null {
  return (runs ?? []).find((r) => r.scope === "full" && r.status === "running") ?? null;
}

/** How many cases passed in their latest result. */
export function passingCount(cases: readonly EvalCase[]): number {
  return cases.filter((c) => c.last_result.status === "passed").length;
}

/** Severity and category of a case's first expectation ("CRITICAL · security"); null when it has none. */
export function caseTag(c: EvalCase): string | null {
  const first = c.expectations[0];
  if (!first) return null;
  const parts = [first.severity, first.category].filter((p): p is NonNullable<typeof p> => !!p);
  return parts.length > 0 ? parts.join(" · ") : first.kind;
}

/**
 * The host agent id a single-case run of a skill's case starts with (AC-95): the host of the skill's
 * latest full run, whatever its status, while that agent still exists; null when it must be asked (AC-96).
 */
export function singleCaseHost(runs: readonly EvalRun[] | null | undefined, agentIds: readonly string[]): string | null {
  const host = latestFullRun(runs)?.host_agent_id;
  return host && agentIds.includes(host) ? host : null;
}
