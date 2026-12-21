import { AppError, NotFoundError } from '../../platform/errors.js';
import { compareRuns, type Comparison } from './domain/compare.js';
import type { Owner, RunRecord, TrialResultRecord } from './domain/types.js';
import type { EvalRepo } from './ports.js';

export const SPARK_RUNS = 10;
export const RECENT_RUNS = 20;

export interface RunDetail {
  run: RunRecord;
  results: TrialResultRecord[];
}

export interface RunComparison extends Comparison {
  older: RunRecord;
  newer: RunRecord;
}

export interface DashboardAgentView {
  id: string;
  name: string;
  model: string;
  enabled: boolean;
  casesTotal: number;
  lastRun: RunRecord | null;
  /** Last `SPARK_RUNS` done full runs, oldest first. */
  spark: RunRecord[];
}

export interface DashboardView {
  agents: DashboardAgentView[];
  recentRuns: RunRecord[];
}

const notComparable = (message: string) => new AppError('not_comparable', message, 422);

/** Read side of the eval pipeline: run history, one run, comparison and the dashboard. No LLM. */
export class EvalReadService {
  constructor(private deps: { evalRepo: EvalRepo }) {}

  private get repo() {
    return this.deps.evalRepo;
  }

  /** Full runs of the owner, every status, newest first. */
  async listRuns(workspaceId: string, owner: Owner, since?: Date): Promise<RunRecord[]> {
    if (!(await this.repo.ownerExists(workspaceId, owner))) throw new NotFoundError('Owner not found');
    return this.repo.listRuns(workspaceId, owner, since);
  }

  async getRun(workspaceId: string, runId: string): Promise<RunDetail> {
    const run = await this.repo.getRun(workspaceId, runId);
    if (!run) throw new NotFoundError('Run not found');
    return { run, results: await this.repo.listResults(runId) };
  }

  async compare(workspaceId: string, aId: string, bId: string): Promise<RunComparison> {
    const [a, b] = await Promise.all([this.repo.getRun(workspaceId, aId), this.repo.getRun(workspaceId, bId)]);
    if (!a || !b) throw new NotFoundError('Run not found');
    if (a.owner.kind !== b.owner.kind || a.owner.id !== b.owner.id) {
      throw notComparable('The runs belong to different agents or skills');
    }
    if (a.status !== 'done' || b.status !== 'done') {
      throw notComparable('Only finished (done) runs can be compared');
    }
    const [older, newer] = a.startedAt.getTime() <= b.startedAt.getTime() ? [a, b] : [b, a];
    const [olderResults, newerResults] = await Promise.all([
      this.repo.listResults(older.id),
      this.repo.listResults(newer.id),
    ]);
    const cmp = compareRuns(
      { casesSnapshot: older.casesSnapshot, results: olderResults },
      { casesSnapshot: newer.casesSnapshot, results: newerResults },
    );
    return { ...cmp, older, newer };
  }

  async dashboard(workspaceId: string): Promise<DashboardView> {
    const [agents, done, recentRuns] = await Promise.all([
      this.repo.dashboardAgents(workspaceId),
      this.repo.doneRunsPerAgent(workspaceId, SPARK_RUNS),
      this.repo.recentRuns(workspaceId, RECENT_RUNS),
    ]);
    const byAgent = new Map<string, RunRecord[]>();
    for (const r of done) {
      const list = byAgent.get(r.owner.id);
      if (list) list.push(r);
      else byAgent.set(r.owner.id, [r]);
    }
    return {
      agents: agents.map((a) => {
        const newestFirst = (byAgent.get(a.id) ?? [])
          .slice()
          .sort((x, y) => y.startedAt.getTime() - x.startedAt.getTime())
          .slice(0, SPARK_RUNS);
        return {
          ...a,
          lastRun: newestFirst[0] ?? null,
          spark: newestFirst.slice().reverse(),
        };
      }),
      recentRuns,
    };
  }
}
