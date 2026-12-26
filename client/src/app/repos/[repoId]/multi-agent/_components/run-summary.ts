/** The texts of one listed multi-agent run (previous and recent runs). */
import type { MultiAgentRunSummary } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";

type Translate = (key: "runSummary.agents" | "runSummary.running" | "runSummary.unknown", values?: { count: number }) => string;

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "22 Dec 2026, 14:05"; the raw string when it does not parse. */
function formatRunDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : DATE_TIME.format(d);
}

/** Date, agents, then time and cost, or "running" instead of the two. `t` reads `multiAgent`. */
export function runSummaryParts(run: MultiAgentRunSummary, t: Translate): string[] {
  const head = [formatRunDate(run.ran_at), t("runSummary.agents", { count: run.agent_count })];
  if (run.status === "running") return [...head, t("runSummary.running")];
  const cost = formatRunCost(run.total_cost_usd);
  return [
    ...head,
    formatRunDuration(run.total_duration_ms),
    run.cost_complete ? cost : `${cost} ${t("runSummary.unknown")}`,
  ];
}
