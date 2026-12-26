/** Pure helpers of the agent selection (agent picker and Configure run). */
import { MULTI_AGENT_MAX, type Agent, type AgentRunEstimate } from "@devdigest/shared";
import { ApiError } from "@/lib/api";

/** What is checked at first: the enabled agents, at most the first 8 in list order (AC-72). */
export function defaultSelection(agents: Pick<Agent, "id" | "enabled">[]): string[] {
  return agents
    .filter((a) => a.enabled)
    .slice(0, MULTI_AGENT_MAX)
    .map((a) => a.id);
}

export interface SelectionEstimate {
  /** The slowest checked agent; null when no checked agent has a duration. */
  durationMs: number | null;
  /** The sum of the known costs; null when no checked agent has one. */
  costUsd: number | null;
  /** Checked agents with a missing duration or cost. */
  withoutHistory: number;
}

export function selectionTotals(
  checkedIds: string[],
  estimates: AgentRunEstimate[] | undefined,
): SelectionEstimate {
  const byAgent = new Map((estimates ?? []).map((e) => [e.agent_id, e]));
  let durationMs: number | null = null;
  let costUsd: number | null = null;
  let withoutHistory = 0;
  for (const id of checkedIds) {
    const duration = byAgent.get(id)?.duration_ms ?? null;
    const cost = byAgent.get(id)?.cost_usd ?? null;
    if (duration != null) durationMs = Math.max(durationMs ?? 0, duration);
    if (cost != null) costUsd = (costUsd ?? 0) + cost;
    if (duration == null || cost == null) withoutHistory += 1;
  }
  return { durationMs, costUsd, withoutHistory };
}

export interface StartErrorInfo {
  kind: "no_diff" | "in_progress" | "gone" | "too_many" | "other";
  /** The multi-agent run that is already running. */
  runId?: string;
}

/** Which of the "Start errors" of ui.md a rejected start is. */
export function startErrorOf(error: unknown): StartErrorInfo {
  if (!(error instanceof ApiError)) return { kind: "other" };
  if (error.status === 422 && error.code === "no_diff") return { kind: "no_diff" };
  if (error.status === 409) {
    const id = (error.details as { id?: unknown } | null | undefined)?.id;
    if (typeof id === "string") return { kind: "in_progress", runId: id };
  }
  if (error.status === 404) return { kind: "gone" };
  if (error.status === 429) return { kind: "too_many" };
  return { kind: "other" };
}
