/* hooks/eval.ts — React Query hooks of the eval pipeline: cases, runs, comparison, dashboard, promote.
   A running run is polled every 2 s (assumption H); a case mutation refreshes the owner's cases
   and the dashboard, a run start or cancel also the owner's runs. */
"use client";

import React from "react";
import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api, type ApiError } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { queryKeys } from "./query-keys";
import type {
  Agent,
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseList,
  EvalCaseUpdate,
  EvalDashboard,
  EvalExpectationInput,
  EvalOwnerKind,
  EvalRun,
  EvalRunAllResult,
  EvalRunComparison,
  EvalRunStartBody,
} from "@devdigest/shared";

export interface EvalOwnerRef {
  kind: EvalOwnerKind;
  id: string;
}

/** Start body of an agent run; a skill run also names the host agent. */
export type StartEvalRunInput = EvalRunStartBody & { host_agent_id?: string };

export const EVAL_POLL_MS = 2000;

const hasRunning = (runs: readonly EvalRun[] | undefined) => runs?.some((r) => r.status === "running") ?? false;

function refreshCases(qc: QueryClient, owner: EvalOwnerRef) {
  void qc.invalidateQueries({ queryKey: queryKeys.evalCases(owner.kind, owner.id) });
  void qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
}

function refreshRuns(qc: QueryClient, owner: EvalOwnerRef) {
  void qc.invalidateQueries({ queryKey: queryKeys.evalRuns(owner.kind, owner.id, undefined).slice(0, 3) });
  refreshCases(qc, owner);
}

// ---- cases ----
export function useEvalCases(owner: EvalOwnerRef | null | undefined) {
  return useQuery({
    queryKey: queryKeys.evalCases(owner?.kind, owner?.id),
    queryFn: () => api.get<EvalCaseList>(`/eval-cases?owner_kind=${owner!.kind}&owner_id=${owner!.id}`),
    enabled: !!owner?.id,
  });
}

export function useEvalCase(id: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.evalCase(id),
    queryFn: () => api.get<EvalCase>(`/eval-cases/${id}`),
    enabled: !!id,
  });
}

/** The prefilled case of a decided finding. 409 / 422 are expected answers, so no retry. */
export function useEvalCaseDraft(findingId: string | null | undefined) {
  return useQuery<EvalCaseDraft, ApiError>({
    queryKey: queryKeys.evalCaseDraft(findingId),
    queryFn: () => api.get<EvalCaseDraft>(`/findings/${findingId}/eval-case-draft`),
    enabled: !!findingId,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

function afterCaseSaved(qc: QueryClient, saved: EvalCase) {
  qc.setQueryData(queryKeys.evalCase(saved.id), saved);
  refreshCases(qc, { kind: saved.owner_kind, id: saved.owner_id });
}

export function useCreateEvalCase() {
  const qc = useQueryClient();
  return useMutation<EvalCase, ApiError, EvalCaseCreate>({
    mutationFn: (input) => api.post<EvalCase>("/eval-cases", input),
    onSuccess: (saved) => afterCaseSaved(qc, saved),
    // The editor and the dialog show the reason under the field.
    meta: { ...INLINE_ERROR_META },
  });
}

export function useUpdateEvalCase() {
  const qc = useQueryClient();
  return useMutation<EvalCase, ApiError, { id: string; body: EvalCaseUpdate }>({
    mutationFn: ({ id, body }) => api.put<EvalCase>(`/eval-cases/${id}`, body),
    onSuccess: (saved) => afterCaseSaved(qc, saved),
    meta: { ...INLINE_ERROR_META },
  });
}

export function useAddEvalExpectation() {
  const qc = useQueryClient();
  return useMutation<EvalCase, ApiError, { caseId: string; expectation: EvalExpectationInput }>({
    mutationFn: ({ caseId, expectation }) => api.post<EvalCase>(`/eval-cases/${caseId}/expectations`, expectation),
    onSuccess: (saved) => afterCaseSaved(qc, saved),
    meta: { ...INLINE_ERROR_META },
  });
}

export function useDeleteEvalCase() {
  const qc = useQueryClient();
  return useMutation<unknown, ApiError, { id: string; owner: EvalOwnerRef }>({
    mutationFn: ({ id }) => api.del<void>(`/eval-cases/${id}`),
    onSuccess: (_d, { id, owner }) => {
      qc.removeQueries({ queryKey: queryKeys.evalCase(id) });
      refreshCases(qc, owner);
    },
  });
}

// ---- runs ----
export function useEvalRuns(owner: EvalOwnerRef | null | undefined, since?: string | null) {
  return useQuery({
    queryKey: queryKeys.evalRuns(owner?.kind, owner?.id, since),
    queryFn: () => {
      const qs = new URLSearchParams({ owner_kind: owner!.kind, owner_id: owner!.id });
      if (since) qs.set("since", since);
      return api.get<EvalRun[]>(`/eval-runs?${qs.toString()}`);
    },
    enabled: !!owner?.id,
    refetchInterval: (query) => (hasRunning(query.state.data) ? EVAL_POLL_MS : false),
  });
}

/** One run with its results; polled while it runs, and when it ends the owner's runs, cases and dashboard refresh. */
export function useEvalRun(id: string | null | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.evalRun(id),
    queryFn: () => api.get<EvalRun>(`/eval-runs/${id}`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === "running" ? EVAL_POLL_MS : false),
  });
  const run = query.data;
  const refreshed = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!run || run.status === "running" || refreshed.current === run.id) return;
    refreshed.current = run.id;
    refreshRuns(qc, { kind: run.owner_kind, id: run.owner_id });
  }, [run, qc]);
  return query;
}

export function useStartEvalRun(owner: EvalOwnerRef) {
  const qc = useQueryClient();
  return useMutation<EvalRun, ApiError, StartEvalRunInput>({
    mutationFn: ({ host_agent_id, ...rest }) => {
      if (owner.kind === "agent") return api.post<EvalRun>(`/agents/${owner.id}/eval-runs`, rest);
      if (!host_agent_id) return Promise.reject(new Error("A skill eval run needs a host agent"));
      return api.post<EvalRun>(`/skills/${owner.id}/eval-runs`, { ...rest, host_agent_id });
    },
    onSuccess: () => refreshRuns(qc, owner),
    // The Run eval dialog and the Evals panel show the reason in place.
    meta: { ...INLINE_ERROR_META },
  });
}

export function useCancelEvalRun() {
  const qc = useQueryClient();
  return useMutation<EvalRun, ApiError, string>({
    mutationFn: (runId) => api.post<EvalRun>(`/eval-runs/${runId}/cancel`),
    onSuccess: (run) => {
      qc.setQueryData(queryKeys.evalRun(run.id), (old: EvalRun | undefined) => (old ? { ...old, ...run } : old));
      refreshRuns(qc, { kind: run.owner_kind, id: run.owner_id });
    },
  });
}

export function useRunAllAgents() {
  const qc = useQueryClient();
  return useMutation<EvalRunAllResult, ApiError, void>({
    mutationFn: () => api.post<EvalRunAllResult>("/eval-runs/all-agents"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: queryKeys.evalRunsAll() });
      void qc.invalidateQueries({ queryKey: queryKeys.evalCasesAll() });
      void qc.invalidateQueries({ queryKey: queryKeys.evalDashboard() });
    },
  });
}

export function useEvalCompare(a: string | null | undefined, b: string | null | undefined) {
  return useQuery<EvalRunComparison, ApiError>({
    queryKey: queryKeys.evalCompare(a, b),
    queryFn: () => api.get<EvalRunComparison>(`/eval-runs/compare?a=${a}&b=${b}`),
    enabled: !!a && !!b,
    retry: false,
  });
}

export function useEvalDashboard() {
  return useQuery({
    queryKey: queryKeys.evalDashboard(),
    queryFn: () => api.get<EvalDashboard>("/eval/dashboard"),
    refetchInterval: (query) => {
      const d = query.state.data;
      const running = !!d && (hasRunning(d.recent_runs) || d.agents.some((a) => a.last_run?.status === "running"));
      return running ? EVAL_POLL_MS : false;
    },
  });
}

export function usePromoteAgentVersion() {
  const qc = useQueryClient();
  return useMutation<Agent, ApiError, { agentId: string; version: number }>({
    mutationFn: ({ agentId, version }) => api.post<Agent>(`/agents/${agentId}/versions/${version}/promote`),
    onSuccess: (agent) => {
      void qc.invalidateQueries({ queryKey: queryKeys.agent(agent.id) });
      void qc.invalidateQueries({ queryKey: queryKeys.agents() });
    },
    // The Compare modal shows "no longer stored" in place.
    meta: { ...INLINE_ERROR_META },
  });
}
