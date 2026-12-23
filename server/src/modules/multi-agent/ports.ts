/**
 * Multi-agent review - ports the service depends on. `MultiAgentRepo` is implemented by
 * `repository.ts`, `MultiRunExecution` by the coordinator of the `reviews` module; the container
 * satisfies `MultiAgentDeps` structurally. Every method that takes a workspace id is scoped to it.
 */
import type { EstimateRun } from './domain/estimate.js';
import type { TotalledRun } from './domain/totals.js';
import type { MultiRunHead, RunPhase, StoredMultiRun } from './domain/view.js';

/** The slice of the app logger the service needs and hands to a run. */
export interface Log {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
}

export interface AgentEstimateRun extends EstimateRun {
  agentId: string;
}

/** One agent of a new multi-agent run, as it is at the start. */
export interface StartingAgent {
  id: string;
  name: string;
  provider: string;
  model: string;
}

export interface NewMultiRun {
  workspaceId: string;
  prId: string;
  headSha: string;
  startedAt: Date;
  /** In the order of the columns. */
  agents: StartingAgent[];
}

/** What can be read and written while the PR is locked against other starts. */
export interface LockedPull {
  /** The multi-agent run of this PR that still has a running agent, or null. */
  runningRunId(): Promise<string | null>;
  /** The parent and one `running` agent run per agent; `runIds` in the order of the agents. */
  createRun(run: NewMultiRun): Promise<{ id: string; runIds: string[] }>;
}

export interface MultiAgentRepo {
  /** Every agent of the workspace. */
  agentIds(workspaceId: string): Promise<string[]>;
  /**
   * Up to `perAgent` newest `done` local runs of each agent that were made with the agent's
   * current provider and model, over all PRs.
   */
  recentRuns(workspaceId: string, perAgent: number): Promise<AgentEstimateRun[]>;
  /**
   * Run `fn` in one transaction that first locks the PR row, so two starts of one PR follow each
   * other. Undefined: the PR is not in the workspace.
   */
  withLockedPull<T>(
    workspaceId: string,
    prId: string,
    fn: (pull: LockedPull) => Promise<T>,
  ): Promise<T | undefined>;
  /** Status, duration and cost of the agent runs of one multi-agent run. */
  runStates(workspaceId: string, multiRunId: string): Promise<TotalledRun[]>;
  /** The ids of the agent runs of one multi-agent run. */
  runIds(workspaceId: string, multiRunId: string): Promise<string[]>;
  /** The multi-agent run with its agent runs, reviews and findings; a fixed number of queries. */
  findRun(workspaceId: string, multiRunId: string): Promise<StoredMultiRun | undefined>;
  hasRepo(workspaceId: string, repoId: string): Promise<boolean>;
  /**
   * The newest multi-agent runs of a repository (of one PR with `prId`) that still have an agent
   * run, newest first.
   */
  listRuns(
    workspaceId: string,
    repoId: string,
    filter: { prId?: string; limit: number },
  ): Promise<ListedMultiRun[]>;
}

export interface ListedMultiRun extends MultiRunHead {
  runs: TotalledRun[];
}

/** The parallel execution of agents (`reviews/multi-run.ts`), seen from here. */
export interface MultiRunExecution {
  /** Undefined: the PR or one of the agents is not in the workspace. */
  open(
    workspaceId: string,
    prId: string,
    agentIds: string[],
  ): Promise<
    | {
        headSha: string;
        hasDiff: boolean;
        /** In the order of `agentIds`. */
        agents: StartingAgent[];
        /** Runs in the background; `runIds` are in the order of `agents`. */
        start(run: { startedAt: Date; runIds: string[] }, onFinished: () => void, log?: Log): void;
      }
    | undefined
  >;
  /** Null: not an open run of a multi-agent run of this process. */
  phase(runId: string): RunPhase | null;
}

export interface MultiAgentDeps {
  multiAgent: MultiAgentRepo;
  multiRuns: MultiRunExecution;
}
