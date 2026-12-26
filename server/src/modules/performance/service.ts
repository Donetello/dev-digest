import { NotFoundError } from '../../platform/errors.js';
import {
  HISTORY_LIMIT,
  performanceOf,
  previousPeriod,
  totalsOf,
  type AgentStatsView,
  type Performance,
  type Period,
} from './domain.js';
import type { PerformanceDeps } from './ports.js';

/** Reads only: nothing here starts a review, calls a model or writes. */
export class PerformanceService {
  constructor(private readonly deps: PerformanceDeps) {}

  async performance(workspaceId: string, period: Period, now = new Date()): Promise<Performance> {
    const repo = this.deps.performanceRepo;
    const [agents, runs, previousRuns, latestRunAt] = await Promise.all([
      repo.agents(workspaceId),
      repo.runs(workspaceId, period),
      repo.runs(workspaceId, previousPeriod(period, now)),
      repo.latestRunAt(workspaceId),
    ]);
    return performanceOf({ period, now, agents, runs, previousRuns, latestRunAt });
  }

  async agentStats(workspaceId: string, agentId: string, period: Period): Promise<AgentStatsView> {
    const repo = this.deps.performanceRepo;
    const agents = await repo.agents(workspaceId);
    if (!agents.some((a) => a.id === agentId)) throw new NotFoundError('Agent not found');
    const [runs, latestRunAt, counts, history] = await Promise.all([
      repo.runs(workspaceId, period, agentId),
      repo.latestRunAt(workspaceId, agentId),
      repo.findingCounts(workspaceId, period, agentId),
      repo.history(workspaceId, period, agentId, HISTORY_LIMIT),
    ]);
    return { period, totals: totalsOf(runs), latestRunAt, ...counts, history };
  }
}
