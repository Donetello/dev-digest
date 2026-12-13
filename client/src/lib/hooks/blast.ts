/* hooks/blast.ts — React Query hook for the PR's blast radius (read from the stored repo-intel index). */
"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { queryKeys } from "./query-keys";
import type { BlastRadiusResponse, BlastReason } from "@devdigest/shared";

export type { BlastReason };

/** GET /pulls/:id/blast: the shared BlastRadiusResponse (BlastRadius + degraded, reason, stats, indexed_sha). */
export type PrBlastRadius = BlastRadiusResponse;

/** Changed symbols → downstream callers, endpoints and crons (no model call). */
export function usePrBlast(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prBlast(prId),
    queryFn: () => api.get<PrBlastRadius>(`/pulls/${prId}/blast`),
    enabled: !!prId,
  });
}
