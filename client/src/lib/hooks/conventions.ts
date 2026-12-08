/* hooks/conventions.ts — React Query hooks for the Conventions page (list, extract, accept/reject/edit). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { queryKeys } from "./query-keys";
import type { ConventionCandidate, ConventionList, UpdateConventionInput } from "@devdigest/shared";

export function useConventions(repoId: string) {
  return useQuery({
    queryKey: queryKeys.conventions(repoId),
    queryFn: () => api.get<ConventionList>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/** Runs a scan; the returned list replaces the cached one. */
export function useExtractConventions(repoId: string) {
  const qc = useQueryClient();
  return useMutation<ConventionList, ApiError, void>({
    mutationFn: () => api.post<ConventionList>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (list) => qc.setQueryData(queryKeys.conventions(repoId), list),
  });
}

/** Accept / reject / edit one candidate; the row is swapped in the cache (no refetch). */
export function useUpdateConvention(repoId: string) {
  const qc = useQueryClient();
  return useMutation<ConventionCandidate, ApiError, { id: string; patch: UpdateConventionInput }>({
    mutationFn: ({ id, patch }) => api.patch<ConventionCandidate>(`/conventions/${id}`, patch),
    onSuccess: (updated) =>
      qc.setQueryData<ConventionList>(queryKeys.conventions(repoId), (old) =>
        old ? { ...old, candidates: old.candidates.map((c) => (c.id === updated.id ? updated : c)) } : old,
      ),
  });
}
