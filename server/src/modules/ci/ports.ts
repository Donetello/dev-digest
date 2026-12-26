import type { CiGitHub, RunnerBundle } from '../../platform/ports.js';
import type {
  CiAgent,
  CiRepoRef,
  CiRunRecord,
  CiSkillLink,
  Installation,
  NewCiRun,
  NewInstallation,
} from './domain/types.js';

export interface CiRepo {
  getAgent(workspaceId: string, agentId: string): Promise<CiAgent | undefined>;
  /** The skills linked to the agent, in link order, disabled ones included. */
  listSkillLinks(agentId: string): Promise<CiSkillLink[]>;
  getRepo(workspaceId: string, repoId: string): Promise<CiRepoRef | undefined>;
  /** Newest export first. */
  listInstallations(workspaceId: string, filter?: { agentId?: string; repo?: string }): Promise<Installation[]>;
  /** One installation per `(agent, repo)`: a second export replaces it. */
  saveInstallation(input: NewInstallation): Promise<Installation>;
  /** Newest first. */
  listRuns(workspaceId: string, opts: { agentId?: string; limit: number }): Promise<CiRunRecord[]>;
  /** The newest run of each of the installations that has one, by installation id. */
  lastRuns(workspaceId: string, installationIds: string[]): Promise<Map<string, CiRunRecord>>;
  /** Which of these GitHub runs are stored already, as `<run id>#<attempt>`. */
  knownRuns(workspaceId: string, repo: string, githubRunIds: string[]): Promise<Set<string>>;
  /** The results of one workflow run, as one unit. A stored one is skipped; returns how many were new. */
  saveRuns(workspaceId: string, runs: NewCiRun[]): Promise<number>;
}

export interface CiDeps {
  ciRepo: CiRepo;
  /** Rejects with `ConfigError` when no GitHub token is configured. */
  ciGitHub(): Promise<CiGitHub>;
  runnerBundle: RunnerBundle;
}
