/* hooks/onboarding-tour.ts — React Query hooks for the Onboarding Tour of a repository:
     GET  /repos/:id/onboarding-tour → OnboardingTourState
     POST /repos/:id/onboarding-tour → 202, starts a generation (no body). */
"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OnboardingTourStarted, OnboardingTourState } from "@devdigest/shared";
import { api } from "../api";
import { queryKeys } from "./query-keys";

/** While a generation or a clone runs the state is asked for this often (A-17). */
export const TOUR_BUSY_POLL_MS = 3000;
/** Otherwise this often, so a second open tab learns of a generation too (A-17). */
export const TOUR_IDLE_POLL_MS = 5000;

/** The poll interval for a known state. */
export function tourPollMs(state: OnboardingTourState | undefined): number {
  return state && (state.generating || state.repo_state === "cloning") ? TOUR_BUSY_POLL_MS : TOUR_IDLE_POLL_MS;
}

/** GET /repos/:id/onboarding-tour — the tour, if any, and the state of the clone and the generation. */
export function useOnboardingTour(repoId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.onboardingTour(repoId),
    queryFn: () => api.get<OnboardingTourState>(`/repos/${repoId}/onboarding-tour`),
    enabled: !!repoId,
    refetchInterval: (query) => tourPollMs(query.state.data),
  });
}

/**
 * POST /repos/:id/onboarding-tour (`mutate()`). After the 202 the cache says `generating: true` at once;
 * a GET sent before the POST is cancelled so that its older answer cannot put `false` back (A-17).
 * A failed POST changes nothing; the global toast shows the error.
 */
export function useGenerateTour(repoId: string | null | undefined) {
  const qc = useQueryClient();
  const key = queryKeys.onboardingTour(repoId);
  return useMutation({
    mutationFn: () => api.post<OnboardingTourStarted>(`/repos/${repoId}/onboarding-tour`),
    onSuccess: async () => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<OnboardingTourState>(key, (old) => (old ? { ...old, generating: true } : old));
    },
  });
}
