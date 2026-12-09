import type { Agent } from "@devdigest/shared";

/** The fields Save agent stores. `enabled` is left out: it saves on its own. */
export type AgentDraft = Pick<
  Agent,
  "name" | "description" | "provider" | "model" | "system_prompt" | "strategy" | "ci_fail_on" | "repo_intel"
>;

export function draftOf(agent: Agent): AgentDraft {
  return {
    name: agent.name,
    description: agent.description,
    provider: agent.provider,
    model: agent.model,
    system_prompt: agent.system_prompt,
    strategy: agent.strategy,
    ci_fail_on: agent.ci_fail_on,
    repo_intel: agent.repo_intel,
  };
}

export function isDraftDirty(agent: Agent, draft: AgentDraft): boolean {
  const saved = draftOf(agent);
  return (Object.keys(saved) as (keyof AgentDraft)[]).some((k) => saved[k] !== draft[k]);
}
