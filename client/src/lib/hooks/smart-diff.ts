/* hooks/smart-diff.ts — React Query hook for the Smart Diff (files grouped by role). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { queryKeys } from "./query-keys";
import type { SmartDiffResponse } from "@devdigest/shared";

/** Deterministic grouping of the PR's files by role + finding lines (no model call). */
export function usePrSmartDiff(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prSmartDiff(prId),
    queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`),
    enabled: !!prId,
  });
}
