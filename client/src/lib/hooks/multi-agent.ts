/* hooks/multi-agent.ts — estimates, start, results and history of multi-agent reviews.
   Their queries say `inlineError`: the screens show the error in place, and a polled page
   must not raise a toast on every failed request. */
"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { queryKeys } from "./query-keys";
import type {
  AgentRunEstimate,
  MultiAgentRun,
  MultiAgentRunStart,
  MultiAgentRunStarted,
  MultiAgentRunSummary,
} from "@devdigest/shared";

const META = { ...INLINE_ERROR_META };
const RUN_POLL_MS = 2500;
const LIST_POLL_MS = 4000;

/** Expected duration and cost of every agent, from its past runs. */
export function useRunEstimates() {
  return useQuery({
    queryKey: queryKeys.runEstimates(),
    queryFn: () => api.get<AgentRunEstimate[]>("/agents/run-estimates"),
    meta: META,
  });
}

/** The newest multi-agent runs of a repository, or of one of its PRs. */
export function useMultiAgentRuns(repoId: string | null | undefined, prId?: string | null) {
  return useQuery({
    queryKey: queryKeys.multiAgentRuns(repoId, prId),
    queryFn: () =>
      api.get<MultiAgentRunSummary[]>(
        `/repos/${repoId}/multi-agent-runs${prId ? `?pr_id=${encodeURIComponent(prId)}` : ""}`,
      ),
    enabled: !!repoId,
    refetchOnMount: "always",
    refetchInterval: (query) =>
      (query.state.data ?? []).some((r) => r.status === "running") ? LIST_POLL_MS : false,
    meta: META,
  });
}

/** One run with its columns. Polls while it is running, also after a failed refresh. */
export function useMultiAgentRun(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.multiAgentRun(id),
    queryFn: () => api.get<MultiAgentRun>(`/multi-agent-runs/${encodeURIComponent(id!)}`),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data?.status === "running" ? RUN_POLL_MS : false),
    meta: META,
  });
}

export function useStartMultiAgentRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ prId, agentIds }: { prId: string; agentIds: string[] }) => {
      const body: MultiAgentRunStart = { agent_ids: agentIds };
      return api.post<MultiAgentRunStarted>(`/pulls/${prId}/multi-agent-run`, body);
    },
    meta: META,
    onSuccess: (_d, { prId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.multiAgentRunsAll() });
      qc.invalidateQueries({ queryKey: queryKeys.prActiveRuns(prId) });
      qc.invalidateQueries({ queryKey: queryKeys.prRuns(prId) });
    },
  });
}
