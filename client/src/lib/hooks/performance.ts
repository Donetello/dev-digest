/* hooks/performance.ts — React Query hooks of the Stats tab and of Agent Performance. Reads only.
   A period is whole days, so both screens ask with the same `from` all day long. */
"use client";

import { useQuery } from "@tanstack/react-query";
import type { AgentPerf, AgentStats } from "@devdigest/shared";
import { api, type ApiError } from "../api";
import { INLINE_ERROR_META } from "../mutation-errors";
import { periodQuery, type Period } from "../period";
import { queryKeys } from "./query-keys";

// A review or a decision made a moment ago must be in the numbers when the screen opens.
const FRESH = { staleTime: 0, meta: { ...INLINE_ERROR_META } };

export function useAgentPerformance(period: Period) {
  const query = periodQuery(period, new Date());
  return useQuery<AgentPerf, ApiError>({
    queryKey: queryKeys.agentPerformance(query),
    queryFn: () => api.get<AgentPerf>(`/agents/performance?${query}`),
    ...FRESH,
  });
}

export function useAgentStats(agentId: string, period: Period) {
  const query = periodQuery(period, new Date());
  return useQuery<AgentStats, ApiError>({
    queryKey: queryKeys.agentStats(agentId, query),
    queryFn: () => api.get<AgentStats>(`/agents/${agentId}/stats?${query}`),
    ...FRESH,
  });
}
