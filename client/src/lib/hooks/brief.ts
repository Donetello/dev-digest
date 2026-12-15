/* hooks/brief.ts — React Query hooks for the PR Brief of a pull request:
     GET  /pulls/:id/brief → PrBriefState
     POST /pulls/:id/brief → 202, starts a generation (no body). */
"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PrBriefStarted, PrBriefState } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

/** While a generation runs the state is asked for this often (EC-23). */
export const BRIEF_BUSY_POLL_MS = 3000;
/** Otherwise this often, so a second open tab learns of a generation too (EC-23). */
export const BRIEF_IDLE_POLL_MS = 5000;

/** The poll interval for a known state. */
export function briefPollMs(state: PrBriefState | undefined): number {
  return state?.generating ? BRIEF_BUSY_POLL_MS : BRIEF_IDLE_POLL_MS;
}

/** GET /pulls/:id/brief — the stored brief, if any, and the state of the generation. Never starts one (NFR-1). */
export function usePrBrief(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.prBrief(prId),
    queryFn: () => api.get<PrBriefState>(`/pulls/${prId}/brief`),
    enabled: !!prId,
    refetchInterval: (query) => briefPollMs(query.state.data),
  });
}

/**
 * POST /pulls/:id/brief (`mutate()`). After the 202 the cache says `generating: true` at once;
 * a GET sent before the POST is cancelled so that its older answer cannot put `false` back.
 * A failed POST changes nothing; the global toast shows the error.
 */
export function useGenerateBrief(prId: string | null | undefined) {
  const qc = useQueryClient();
  const key = queryKeys.prBrief(prId);
  return useMutation({
    mutationFn: () => api.post<PrBriefStarted>(`/pulls/${prId}/brief`),
    onSuccess: async () => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<PrBriefState>(key, (old) => (old ? { ...old, generating: true, last_failure: null } : old));
    },
  });
}

/**
 * A generation changes what other cards show (a refresh of the PR, a new Intent): when `generating` turns
 * false or the brief gets a new `generated_at`, their queries are invalidated once (AC-21, AC-22).
 */
export function useBriefFollowUp(prId: string | null | undefined, state: PrBriefState | undefined) {
  const qc = useQueryClient();
  const seen = React.useRef<{ generating: boolean; generatedAt: string | null } | null>(null);
  const generating = state?.generating;
  const generatedAt = state ? (state.brief?.generated_at ?? null) : undefined;
  React.useEffect(() => {
    if (generating === undefined || generatedAt === undefined) return;
    const prev = seen.current;
    seen.current = { generating, generatedAt };
    if (!prev) return;
    if ((prev.generating && !generating) || prev.generatedAt !== generatedAt) {
      for (const key of [
        queryKeys.prIntent(prId),
        queryKeys.pull(prId),
        queryKeys.prSmartDiff(prId),
        queryKeys.prBlast(prId),
      ]) {
        void qc.invalidateQueries({ queryKey: key });
      }
    }
  }, [qc, prId, generating, generatedAt]);
}
