"use client";

import React from "react";
import { MULTI_AGENT_MAX } from "@devdigest/shared";
import { useAgents } from "@/lib/hooks/agents";
import { useRunEstimates } from "@/lib/hooks/multi-agent";
import { defaultSelection } from "./helpers";

/**
 * Which agents are checked. Until the user changes something the selection is derived (from
 * `initialIds`, else the default one), so agents that load later are checked too. Ids unknown
 * to the agent list are dropped.
 */
export function useAgentSelection(initialIds?: string[]) {
  const agents = useAgents();
  const estimates = useRunEstimates();
  const [chosen, setChosen] = React.useState<string[] | null>(null);
  const list = agents.data ?? [];
  const wanted = new Set(chosen ?? initialIds ?? defaultSelection(list));
  const checked = list.filter((a) => wanted.has(a.id)).map((a) => a.id);
  const blocked: "none" | "too_many" | null =
    checked.length === 0 ? "none" : checked.length > MULTI_AGENT_MAX ? "too_many" : null;

  return {
    agents,
    estimates,
    checked,
    blocked,
    toggle: (id: string) =>
      setChosen(checked.includes(id) ? checked.filter((x) => x !== id) : [...checked, id]),
    clear: () => setChosen([]),
    /** The enabled agents, also when they are more than the limit (the limit text then shows). */
    selectAll: () => setChosen(list.filter((a) => a.enabled).map((a) => a.id)),
    reset: () => setChosen(null),
  };
}
