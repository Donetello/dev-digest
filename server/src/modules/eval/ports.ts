/**
 * Eval pipeline - ports the services depend on. `EvalRepo` is implemented by `repository.ts`;
 * `git` and `llm` come from the container (it satisfies `EvalDeps` structurally).
 * Every method that takes a workspace id is scoped to it.
 */
import type { LLMProvider, UnifiedDiff } from '@devdigest/shared';
import type {
  AgentConfigSnapshot,
  CaseRecord,
  CaseSnapshot,
  Expectation,
  LlmProviderId,
  Owner,
  PrMeta,
  RunRecord,
  TrialResultRecord,
} from './domain/types.js';

/** The slice of the app logger the services need. */
export interface Log {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
}

export interface NewCase {
  workspaceId: string;
  owner: Owner;
  name: string;
  inputDiff: string;
  prMeta: PrMeta;
  expectations: Expectation[];
  source: { kind: 'finding' | 'manual'; findingId: string | null; repo: string | null; prNumber: number | null };
}

export interface CaseContentPatch {
  name: string;
  inputDiff: string;
  prMeta: PrMeta;
  expectations: Expectation[];
}

/** A finding with the PR, repository and review it belongs to (for the "add to eval" draft). */
export interface FindingForDraft {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: string;
  category: string;
  title: string;
  accepted: boolean;
  dismissed: boolean;
  reviewAgentId: string | null;
  pr: { id: string; number: number; title: string; body: string | null; base: string; headSha: string };
  repo: { owner: string; name: string };
}

export interface AgentForRun extends AgentConfigSnapshot {
  id: string;
  name: string;
  enabled: boolean;
  version: number;
}

export interface SkillForRun {
  id: string;
  name: string;
  type: string;
  version: number;
  description: string;
  body: string;
  enabled: boolean;
}

export interface AgentSkillLink {
  enabled: boolean;
  skill: SkillForRun;
}

export interface NewRun {
  workspaceId: string;
  owner: Owner;
  hostAgentId: string | null;
  ownerName: string;
  scope: 'full' | 'single_case';
  caseId: string | null;
  trials: number;
  agentVersion: number;
  skillVersion: number | null;
  config: AgentConfigSnapshot;
  datasetVersion: number;
  casesSnapshot: CaseSnapshot[];
  caseTrialsTotal: number;
}

export interface RunFinish {
  status: 'done' | 'failed';
  error: string | null;
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  invalidCitations: number;
  unlabelled: number;
  casesTotal: number;
  casesPassed: number;
  casesError: number;
  costUsd: number | null;
  durationMs: number;
  finishedAt: Date;
}

/** Metrics written onto a cancelled run: no quality metrics, the counts and the cost of what was stored. */
export interface CancelledMetrics {
  recall: null;
  precision: null;
  groundingPassRate: null;
  invalidCitations: number;
  unlabelled: number;
  casesTotal: number;
  casesPassed: number;
  casesError: number;
  costUsd: number | null;
  durationMs: number;
}

export interface EvalRepo {
  // ---- cases and dataset ----
  ownerExists(workspaceId: string, owner: Owner): Promise<boolean>;
  listCases(workspaceId: string, owner: Owner): Promise<CaseRecord[]>;
  getCase(workspaceId: string, id: string): Promise<CaseRecord | undefined>;
  /** Current dataset version of the owner (0 when it has none). */
  datasetVersion(owner: Owner): Promise<number>;
  /**
   * Run `fn` with a repository bound to ONE transaction: every write made through it commits together,
   * or - if `fn` throws - not at all. The service uses it to pair a case write with `bumpDatasetVersion`.
   */
  transaction<T>(fn: (repo: EvalRepo) => Promise<T>): Promise<T>;
  /** Upsert the dataset row of the owner and add one to its version. The caller decides when (see `transaction`). */
  bumpDatasetVersion(owner: Owner): Promise<void>;
  /** Insert the case. Throws `NameTakenError` (domain/errors) on a name clash. Does not touch the dataset version. */
  createCase(input: NewCase): Promise<CaseRecord>;
  /** Write new content and `revision + 1`; undefined when the case does not exist. Throws `NameTakenError`. Does not touch the dataset version. */
  updateCase(workspaceId: string, id: string, patch: CaseContentPatch): Promise<CaseRecord | undefined>;
  /** Delete the case and return it (its owner is needed for the version bump); undefined when it does not exist. */
  deleteCase(workspaceId: string, id: string): Promise<CaseRecord | undefined>;
  /** Per case: the trials of the newest finished run that holds a result of it, in trial order. */
  lastResults(caseIds: string[]): Promise<Map<string, TrialResultRecord[]>>;

  // ---- the draft from a finding ----
  getFindingForDraft(workspaceId: string, findingId: string): Promise<FindingForDraft | undefined>;
  getAgentName(workspaceId: string, agentId: string): Promise<{ id: string; name: string } | undefined>;
  prPatches(prId: string): Promise<{ path: string; patch: string | null }[]>;

  // ---- runs (Tasks 5, 6) ----
  agentForRun(workspaceId: string, agentId: string): Promise<AgentForRun | undefined>;
  skillForRun(workspaceId: string, skillId: string): Promise<SkillForRun | undefined>;
  /** Links of the agent to skills in link order. */
  skillLinksOf(agentId: string): Promise<AgentSkillLink[]>;
  listAgents(workspaceId: string): Promise<{ id: string; name: string; enabled: boolean }[]>;
  hasRunningRun(owner: Owner): Promise<boolean>;
  insertRun(input: NewRun): Promise<RunRecord>;
  getRun(workspaceId: string, runId: string): Promise<RunRecord | undefined>;
  /** Insert the result and `case_trials_completed + 1` in one transaction, only while the run is `running`. */
  recordTrialResult(runId: string, result: TrialResultRecord): Promise<boolean>;
  listResults(runId: string): Promise<TrialResultRecord[]>;
  /** Only while `running`; false when the run is no longer running. */
  finishRun(runId: string, patch: RunFinish): Promise<boolean>;
  /** `UPDATE ... WHERE status = 'running'` to `cancelled` with `finishedAt`; undefined when the run was not running. Writes no metrics. */
  cancelRun(workspaceId: string, runId: string): Promise<RunRecord | undefined>;
  /** Write the metrics of a run that is already `cancelled` (the service computes them); returns the updated run. */
  setCancelledMetrics(runId: string, values: CancelledMetrics): Promise<RunRecord | undefined>;
  /** Mark every `running` run `failed` with `error`; returns how many. */
  failRunning(error: string): Promise<number>;

  // ---- reads (Task 7): runs come without `casesSnapshot` and `systemPrompt` unless `getRun` ----
  /** Full-scope runs of the owner, every status, newest first; `since` filters on `started_at`. */
  listRuns(workspaceId: string, owner: Owner, since?: Date): Promise<RunRecord[]>;
  /** Every agent of the workspace with the number of its cases. */
  dashboardAgents(workspaceId: string): Promise<DashboardAgentRow[]>;
  /** `done` full runs of the workspace's agents, newest first, at most `perAgent` for each agent. */
  doneRunsPerAgent(workspaceId: string, perAgent: number): Promise<RunRecord[]>;
  /** The newest full runs (any status) of the workspace's agents. */
  recentRuns(workspaceId: string, limit: number): Promise<RunRecord[]>;
}

export interface DashboardAgentRow {
  id: string;
  name: string;
  model: string;
  enabled: boolean;
  casesTotal: number;
}

/** What the services need besides the repository. */
export interface EvalDeps {
  evalRepo: EvalRepo;
  git: { diff(repo: { owner: string; name: string }, base: string, head: string): Promise<UnifiedDiff> };
  llm(id: LlmProviderId): Promise<LLMProvider>;
}
