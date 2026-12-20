import type { EvalExpectation } from '@devdigest/shared';

/**
 * Eval pipeline - domain types. Plain data, no I/O. The repository maps table
 * rows to these; the service and the pure rules speak only these.
 */

/** One run of a case may take at most this long (180 s). */
export const TRIAL_DEADLINE_MS = 180_000;

export type OwnerKind = 'agent' | 'skill';
export interface Owner {
  kind: OwnerKind;
  id: string;
}

export type LlmProviderId = 'openai' | 'anthropic' | 'openrouter';
export type ReviewStrategyId = 'single-pass' | 'map-reduce' | 'auto';

export type Expectation = EvalExpectation;

export interface PrMeta {
  title: string;
  description: string | null;
}

export interface CaseSource {
  kind: 'finding' | 'manual';
  findingId: string | null;
  repo: string | null;
  prNumber: number | null;
}

export interface CaseRecord {
  id: string;
  workspaceId: string;
  owner: Owner;
  name: string;
  inputDiff: string;
  prMeta: PrMeta;
  expectations: Expectation[];
  source: CaseSource;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}

/** A case as frozen into a run (`eval_runs.cases_snapshot`). */
export interface CaseSnapshot {
  id: string;
  revision: number;
  name: string;
  input_diff: string;
  pr_meta: PrMeta;
  expectations: Expectation[];
}

export interface AgentConfigSnapshot {
  provider: LlmProviderId;
  model: string;
  strategy: ReviewStrategyId;
  systemPrompt: string;
}

export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled';
export type RunScope = 'full' | 'single_case';
export type TrialStatus = 'passed' | 'failed' | 'error';

export interface RunRecord extends AgentConfigSnapshot {
  id: string;
  workspaceId: string;
  owner: Owner;
  hostAgentId: string | null;
  ownerName: string;
  scope: RunScope;
  caseId: string | null;
  status: RunStatus;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  trials: number;
  agentVersion: number;
  skillVersion: number | null;
  datasetVersion: number;
  casesSnapshot: CaseSnapshot[];
  caseTrialsTotal: number;
  caseTrialsCompleted: number;
  recall: number | null;
  precision: number | null;
  groundingPassRate: number | null;
  invalidCitations: number;
  unlabelled: number;
  casesTotal: number;
  casesPassed: number;
  casesError: number;
  costUsd: number | null;
  durationMs: number | null;
}

/** A grounded finding as stored in a result, with the expectations it matched. */
export interface ResultFinding {
  file: string;
  start_line: number;
  end_line: number;
  severity: string;
  category: string;
  title: string;
  matched_expectation_ids: string[];
}

/** A finding the grounding gate dropped. */
export interface DroppedRecord {
  file: string;
  start_line: number;
  end_line: number;
  title: string;
  reason: string;
}

export interface TrialResultRecord {
  runId: string;
  caseId: string;
  caseRevision: number;
  trial: number;
  status: TrialStatus;
  error: string | null;
  grounded: ResultFinding[];
  dropped: DroppedRecord[];
  foundExpectationIds: string[];
  returned: number;
  mustFindTotal: number;
  mustFindFound: number;
  tp: number;
  violations: number;
  unlabelled: number;
  durationMs: number | null;
  costUsd: number | null;
  finishedAt: Date;
}

export type LastResultStatus = TrialStatus | 'never_run' | 'stale';

/** The latest result of a case, derived by `lastResultOf` (assumption O of the plan). */
export interface CaseLastResult {
  status: LastResultStatus;
  expected: number;
  got: number;
  ranAt: Date | null;
  durationMs: number | null;
  costUsd: number | null;
  error: string | null;
}

export interface CaseView {
  case: CaseRecord;
  lastResult: CaseLastResult;
  /** `source.available`: the finding still exists (kind finding) or the case is manual. */
  sourceAvailable: boolean;
}
