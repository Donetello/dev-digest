import { AppError, NotFoundError } from '../../platform/errors.js';
import { ESTIMATE_RUNS, estimate, type AgentEstimate } from './domain/estimate.js';
import { runTotals } from './domain/totals.js';
import {
  buildMultiRunView,
  type MultiRunSummaryView,
  type MultiRunView,
  type StartedMultiRun,
} from './domain/view.js';
import type { Log, MultiAgentDeps } from './ports.js';

/** How many multi-agent runs a list offers. */
const LIST_LIMIT = 10;

/** Use cases of the multi-agent review. */
export class MultiAgentService {
  constructor(
    private deps: MultiAgentDeps,
    private log: Log,
  ) {}

  /** One estimate per agent of the workspace, also for agents without any history. */
  async estimates(workspaceId: string): Promise<AgentEstimate[]> {
    const [agentIds, runs] = await Promise.all([
      this.deps.multiAgent.agentIds(workspaceId),
      this.deps.multiAgent.recentRuns(workspaceId, ESTIMATE_RUNS),
    ]);
    return agentIds.map((agentId) => ({
      agentId,
      ...estimate(runs.filter((r) => r.agentId === agentId)),
    }));
  }

  /**
   * Accept a run of several agents on one PR and start it in the background. Nothing is stored
   * unless the whole start is accepted. `log` also receives the lines of the agents' runs.
   */
  async start(
    workspaceId: string,
    prId: string,
    agentIds: string[],
    log: Log = this.log,
  ): Promise<StartedMultiRun> {
    const target = await this.deps.multiRuns.open(workspaceId, prId, agentIds);
    if (!target) throw new NotFoundError('Pull request or agent not found');
    if (!target.hasDiff) {
      throw new AppError('no_diff', 'This pull request has no changed files to review', 422);
    }

    const created = await this.deps.multiAgent.withLockedPull(workspaceId, prId, async (pull) => {
      const running = await pull.runningRunId();
      if (running) {
        throw new AppError(
          'multi_run_in_progress',
          'A multi-agent run of this pull request is still running',
          409,
          { id: running },
        );
      }
      const startedAt = new Date();
      const run = await pull.createRun({
        workspaceId,
        prId,
        headSha: target.headSha,
        startedAt,
        agents: target.agents,
      });
      return { ...run, startedAt };
    });
    if (!created) throw new NotFoundError('Pull request not found');

    const { id, runIds, startedAt } = created;
    this.log.info({ id, prId, agents: runIds.length }, 'multi-agent: run started');
    target.start({ startedAt, runIds }, () => void this.logFinished(workspaceId, id), log);

    return {
      id,
      prId,
      runs: target.agents.map((agent, index) => ({
        runId: runIds[index]!,
        agentId: agent.id,
        agentName: agent.name,
      })),
    };
  }

  /** One multi-agent run with its columns, locations and totals. Reads only. */
  async read(workspaceId: string, id: string): Promise<MultiRunView> {
    // Memory BEFORE the database: a phase read after the status could belong to an older state.
    const runIds = await this.deps.multiAgent.runIds(workspaceId, id);
    const phases = new Map(runIds.map((runId) => [runId, this.deps.multiRuns.phase(runId)]));
    const run = await this.deps.multiAgent.findRun(workspaceId, id);
    if (!run) throw new NotFoundError('Multi-agent run not found');
    return buildMultiRunView(run, (runId) => phases.get(runId) ?? null);
  }

  /** The newest multi-agent runs of a repository, or of one of its PRs. */
  async list(workspaceId: string, repoId: string, prId?: string): Promise<MultiRunSummaryView[]> {
    if (!(await this.deps.multiAgent.hasRepo(workspaceId, repoId))) {
      throw new NotFoundError('Repository not found');
    }
    const listed = await this.deps.multiAgent.listRuns(workspaceId, repoId, {
      ...(prId ? { prId } : {}),
      limit: LIST_LIMIT,
    });
    return listed.map(({ runs, ...run }) => ({ ...run, ...runTotals(runs), agentCount: runs.length }));
  }

  /** The second log line of a run: counts, duration and cost only. Never rejects. */
  private async logFinished(workspaceId: string, id: string): Promise<void> {
    try {
      const runs = await this.deps.multiAgent.runStates(workspaceId, id);
      const statuses: Record<string, number> = {};
      for (const { status } of runs) statuses[status ?? 'unknown'] = (statuses[status ?? 'unknown'] ?? 0) + 1;
      const { totalDurationMs, totalCostUsd } = runTotals(runs);
      this.log.info(
        { id, statuses, durationMs: totalDurationMs, costUsd: totalCostUsd },
        'multi-agent: run finished',
      );
    } catch {
      this.log.warn({ id }, 'multi-agent: could not read the finished run');
    }
  }
}
