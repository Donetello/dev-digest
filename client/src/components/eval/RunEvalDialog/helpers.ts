/* RunEvalDialog/helpers — pure choices of the Run eval dialog: which agent hosts the run. */
import type { AgentListItem, EvalRun } from "@devdigest/shared";

/** The host agent of the newest full run, whatever its status. */
export function latestHostId(runs: readonly EvalRun[] | null | undefined): string | undefined {
  return [...(runs ?? [])]
    .filter((r) => r.scope === "full" && r.host_agent_id)
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0]?.host_agent_id ?? undefined;
}

/**
 * The agent whose model runs the review: the owner itself, or for a skill the picked host, else the last
 * run's host, else the first agent - each only while it still exists.
 */
export function resolveHostId(input: {
  ownerKind: "agent" | "skill";
  ownerId: string;
  agents: readonly AgentListItem[];
  picked: string | null;
  latest: string | undefined;
}): string | null {
  const { ownerKind, ownerId, agents, picked, latest } = input;
  if (ownerKind !== "skill") return ownerId;
  const exists = (id: string | null | undefined) => !!id && agents.some((a) => a.id === id);
  return (exists(picked) ? picked : null) ?? (exists(latest) ? (latest ?? null) : null) ?? agents[0]?.id ?? null;
}
