/* hooks/intent.ts — React Query hooks for the PR intent (read what is stored; derive on demand). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { queryKeys } from "./query-keys";
import type { PrIntentRecord } from "@devdigest/shared";

/** The stored intent, or `null` when none was derived yet. GET never computes it. */
export function usePrIntent(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prIntent(prId),
    queryFn: () => api.get<PrIntentRecord | null>(`/pulls/${prId}/intent`),
    enabled: !!prId,
  });
}

/** Derives the intent now; the returned record replaces the cached one (no refetch). */
export function useRecomputePrIntent(prId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation<PrIntentRecord, ApiError, void>({
    mutationFn: () => api.post<PrIntentRecord>(`/pulls/${prId}/intent`),
    onSuccess: (record) => qc.setQueryData(queryKeys.prIntent(prId), record),
  });
}
