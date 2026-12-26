/* hooks/ci.ts — React Query hooks of Export to CI: wizard preview and export, an agent's
   installations, the CI runs, and the pull of new run artifacts (on open, then every minute). */
"use client";

import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { queryKeys } from "./query-keys";
import type {
  AgentCi,
  CiExport,
  CiExportInput,
  CiPreview,
  CiPreviewInput,
  CiRefreshResult,
  CiRunList,
} from "@devdigest/shared";

export const CI_REFRESH_MS = 60_000;

function refreshCiLists(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: queryKeys.ciRuns() });
  void qc.invalidateQueries({ queryKey: queryKeys.agentCiAll() });
}

/** The files an export would create. The previous answer of the same repository stays while new settings load. */
export function useCiPreview(agentId: string, input: CiPreviewInput | null) {
  return useQuery<CiPreview, ApiError>({
    queryKey: queryKeys.ciPreview(agentId, input?.repo_id, input?.settings ?? null),
    queryFn: () => api.post<CiPreview>(`/agents/${agentId}/ci/preview`, input),
    enabled: !!input,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === input?.repo_id ? previous : undefined,
    retry: false,
    gcTime: 0,
  });
}

export function useCiExport(agentId: string) {
  const qc = useQueryClient();
  return useMutation<CiExport, ApiError, CiExportInput>({
    mutationFn: (input) => api.post<CiExport>(`/agents/${agentId}/ci/export`, input),
    onSuccess: () => refreshCiLists(qc),
    // The wizard shows the reason in its window.
    meta: { ...INLINE_ERROR_META },
  });
}

export function useAgentCi(agentId: string) {
  return useQuery<AgentCi, ApiError>({
    queryKey: queryKeys.agentCi(agentId),
    queryFn: () => api.get<AgentCi>(`/agents/${agentId}/ci`),
  });
}

export function useCiRuns() {
  return useQuery<CiRunList, ApiError>({
    queryKey: queryKeys.ciRuns(),
    queryFn: () => api.get<CiRunList>("/ci/runs"),
  });
}

/** Asks the API to fetch new runs from GitHub, then reloads the run lists. */
export function useCiRefresh() {
  const qc = useQueryClient();
  return useQuery<CiRefreshResult, ApiError>({
    queryKey: queryKeys.ciRefresh(),
    queryFn: async () => {
      const result = await api.post<CiRefreshResult>("/ci/runs/refresh");
      refreshCiLists(qc);
      return result;
    },
    staleTime: 0,
    refetchInterval: CI_REFRESH_MS,
    retry: false,
  });
}
