import type { Agent } from "@devdigest/shared";
import { AGENT_TABS, DEFAULT_AGENT_TAB, type AgentTab } from "./constants";

/** The ?tab= value, or Config when missing or unknown. */
export function resolveAgentTab(raw: string | null): AgentTab {
  return (AGENT_TABS as readonly string[]).includes(raw ?? "") ? (raw as AgentTab) : DEFAULT_AGENT_TAB;
}

/** Case-insensitive filter over an agent's name + description. */
export function filterAgents<T extends Pick<Agent, "name" | "description">>(agents: T[], search: string): T[] {
  const q = search.trim().toLowerCase();
  if (!q) return agents;
  return agents.filter((a) => `${a.name} ${a.description}`.toLowerCase().includes(q));
}
