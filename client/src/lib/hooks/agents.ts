/* hooks/agents.ts — React Query hooks for the A2 Agents tab + Agent Editor. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { queryKeys } from "./query-keys";
import { invalidateProjectContext } from "./project-context";
import type {
  Agent,
  AgentListItem,
  AgentSkillLink,
  ModelInfo,
  Provider,
  ReviewStrategy,
  SetAgentSkillsInput,
} from "@devdigest/shared";

export function useAgents() {
  return useQuery({
    queryKey: queryKeys.agents(),
    queryFn: () => api.get<AgentListItem[]>("/agents"),
  });
}

export function useAgent(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.agent(id),
    queryFn: () => api.get<Agent>(`/agents/${id}`),
    enabled: !!id,
  });
}

export interface CreateAgentInput {
  name: string;
  description?: string;
  provider: Provider;
  model: string;
  system_prompt: string;
  output_schema?: unknown;
  strategy?: ReviewStrategy;
  enabled?: boolean;
}

export function useCreateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAgentInput) => api.post<Agent>("/agents", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.agents() }),
  });
}

export interface UpdateAgentInput {
  id: string;
  patch: Partial<
    Pick<
      Agent,
      | "name"
      | "description"
      | "provider"
      | "model"
      | "system_prompt"
      | "output_schema"
      | "strategy"
      | "ci_fail_on"
      | "repo_intel"
      | "enabled"
    >
  >;
}

export function useUpdateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: UpdateAgentInput) => api.put<Agent>(`/agents/${id}`, patch),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: queryKeys.agents() });
      qc.setQueryData(queryKeys.agent(data.id), data);
    },
  });
}

export function useDeleteAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del<{ ok: boolean }>(`/agents/${id}`),
    onSuccess: (_d, id) => {
      // Drop it from the cached list right away so /agents never reopens it. The detail query is
      // left to garbage-collect: removing it while the editor still observes it refetches a 404.
      qc.setQueryData<AgentListItem[]>(queryKeys.agents(), (list) => list?.filter((a) => a.id !== id));
      qc.invalidateQueries({ queryKey: queryKeys.agents() });
      // Its documents no longer count for "Used by" and from-skills lists.
      void invalidateProjectContext(qc);
    },
  });
}

/** An agent's linked skills, in prompt order. */
export function useAgentSkills(agentId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.agentSkills(agentId),
    queryFn: () => api.get<AgentSkillLink[]>(`/agents/${agentId}/skills`),
    enabled: !!agentId,
  });
}

export interface SetAgentSkillsVars {
  agentId: string;
  links: SetAgentSkillsInput["links"];
}

const SET_AGENT_SKILLS = ["set-agent-skills"] as const;

/**
 * Replace an agent's links (list position = order). The new list shows at once;
 * the POSTs run one at a time (`scope`) so the server applies them in order.
 * A failed save is put back only when no newer save is waiting (that one carries
 * the full list), and only the last save refetches, so an earlier one cannot
 * flash its order over a later one. `onError` fires for every failed save.
 */
export function useSetAgentSkills(options: { onError?: (error: ApiError) => void } = {}) {
  const qc = useQueryClient();
  return useMutation<AgentSkillLink[], ApiError, SetAgentSkillsVars, { previous?: AgentSkillLink[] }>({
    mutationKey: SET_AGENT_SKILLS,
    scope: { id: SET_AGENT_SKILLS[0] },
    mutationFn: ({ agentId, links }) => api.post<AgentSkillLink[]>(`/agents/${agentId}/skills`, { links }),
    onMutate: async ({ agentId, links }) => {
      const key = queryKeys.agentSkills(agentId);
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<AgentSkillLink[]>(key);
      qc.setQueryData<AgentSkillLink[]>(
        key,
        links.map((l, order) => ({ agent_id: agentId, skill_id: l.skill_id, order, enabled: l.enabled })),
      );
      return { previous };
    },
    onError: (err, { agentId }, ctx) => {
      const newerWaiting = qc.isMutating({ mutationKey: SET_AGENT_SKILLS }) > 1;
      if (ctx?.previous && !newerWaiting) qc.setQueryData(queryKeys.agentSkills(agentId), ctx.previous);
      options.onError?.(err);
    },
    onSettled: (_data, _err, { agentId }) => {
      if (qc.isMutating({ mutationKey: SET_AGENT_SKILLS }) > 1) return;
      return Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.agentSkills(agentId) }),
        qc.invalidateQueries({ queryKey: queryKeys.agents() }),
        qc.invalidateQueries({ queryKey: queryKeys.skills() }),
        qc.invalidateQueries({ queryKey: queryKeys.skillAll() }),
        invalidateProjectContext(qc),
      ]);
    },
  });
}

/** Dynamic model list for a provider (editor model picker). */
export function useProviderModels(provider: Provider | null | undefined) {
  return useQuery({
    queryKey: queryKeys.providerModels(provider),
    queryFn: () => api.get<ModelInfo[]>(`/providers/${provider}/models`),
    enabled: !!provider,
    staleTime: 5 * 60_000,
  });
}
