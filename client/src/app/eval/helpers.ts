/* helpers — pure derivations of the /eval dashboard. */
import { EVAL_LIMITS, type EvalDashboardAgent } from "@devdigest/shared";

/**
 * What "Run all agents" will most likely start, for the confirmation text: enabled agents with 1 to 50 cases.
 * (A missing API key or a run in progress is only known to the server, which skips such agents.)
 */
export function runAllScope(agents: readonly EvalDashboardAgent[]): { agents: number; cases: number } {
  const eligible = agents.filter((a) => a.enabled && a.cases_total > 0 && a.cases_total <= EVAL_LIMITS.maxCasesPerRun);
  return { agents: eligible.length, cases: eligible.reduce((sum, a) => sum + a.cases_total, 0) };
}
