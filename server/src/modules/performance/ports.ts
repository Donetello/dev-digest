import type { AgentRef, Count, HistoryRun, Period, RunFact } from './domain.js';

/** Reads of stored runs, reviews and findings. Runs that are still going are never returned. */
export interface PerformanceRepo {
  agents(workspaceId: string): Promise<AgentRef[]>;
  runs(workspaceId: string, period: Period, agentId?: string): Promise<RunFact[]>;
  latestRunAt(workspaceId: string, agentId?: string): Promise<Date | null>;
  findingCounts(
    workspaceId: string,
    period: Period,
    agentId: string,
  ): Promise<{ bySeverity: Count[]; byCategory: Count[] }>;
  history(workspaceId: string, period: Period, agentId: string, limit: number): Promise<HistoryRun[]>;
}

export interface PerformanceDeps {
  performanceRepo: PerformanceRepo;
}
