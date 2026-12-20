import { z } from 'zod';

/**
 * Eval pipeline contracts (regression sets for reviewer agents and skills).
 *
 * Identical in both copies of `vendor/shared` (server and client) and outside
 * the shared-sync baseline. Response schemas carry no `.default()`.
 */

export const EVAL_LIMITS = {
  nameMax: 80,
  maxExpectations: 50,
  maxCasesPerRun: 50,
  minTrials: 1,
  maxTrials: 3,
} as const;

// ---- Owner, expectations ----
export const EvalOwnerKind = z.enum(['agent', 'skill']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalExpectationKind = z.enum(['must_find', 'must_not_flag']);
export type EvalExpectationKind = z.infer<typeof EvalExpectationKind>;

const EvalSeverity = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']);
const EvalCategory = z.enum(['bug', 'security', 'perf', 'style', 'test']);

const expectationFields = {
  kind: EvalExpectationKind,
  file: z.string().min(1),
  start_line: z.number().int().min(1),
  end_line: z.number().int().min(1),
  severity: EvalSeverity.optional(),
  category: EvalCategory.optional(),
  title: z.string().optional(),
  source_finding_id: z.string().uuid().optional(),
};

const endNotBeforeStart = (v: { start_line: number; end_line: number }) =>
  v.end_line >= v.start_line;
const endNotBeforeStartMsg = { message: 'end_line must be >= start_line', path: ['end_line'] };

export const EvalExpectation = z
  .object({ id: z.string().uuid(), ...expectationFields })
  .refine(endNotBeforeStart, endNotBeforeStartMsg);
export type EvalExpectation = z.infer<typeof EvalExpectation>;

/** An expectation as sent by a client: `id` is optional (the server assigns it). */
export const EvalExpectationInput = z
  .object({ id: z.string().uuid().optional(), ...expectationFields })
  .refine(endNotBeforeStart, endNotBeforeStartMsg);
export type EvalExpectationInput = z.infer<typeof EvalExpectationInput>;

export const EvalPrMeta = z.object({
  title: z.string(),
  description: z.string().nullable(),
});
export type EvalPrMeta = z.infer<typeof EvalPrMeta>;

// ---- Case ----
export const EvalCaseSource = z.object({
  kind: z.enum(['finding', 'manual']),
  finding_id: z.string().uuid().optional(),
  repo: z.string().optional(),
  pr_number: z.number().int().optional(),
  available: z.boolean(),
});
export type EvalCaseSource = z.infer<typeof EvalCaseSource>;

export const EvalCaseLastResult = z.object({
  status: z.enum(['passed', 'failed', 'error', 'never_run', 'stale']),
  expected: z.number().int(),
  got: z.number().int(),
  ran_at: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
});
export type EvalCaseLastResult = z.infer<typeof EvalCaseLastResult>;

export const EvalCase = z.object({
  id: z.string().uuid(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string().uuid(),
  name: z.string().min(1).max(EVAL_LIMITS.nameMax),
  input_diff: z.string().min(1),
  pr_meta: EvalPrMeta,
  expectations: z.array(EvalExpectation).max(EVAL_LIMITS.maxExpectations),
  source: EvalCaseSource,
  last_result: EvalCaseLastResult,
  created_at: z.string(),
  updated_at: z.string(),
});
export type EvalCase = z.infer<typeof EvalCase>;

export const EvalCaseList = z.object({
  cases: z.array(EvalCase),
  dataset_version: z.number().int(),
});
export type EvalCaseList = z.infer<typeof EvalCaseList>;

export const EvalCaseCreate = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string().uuid(),
  name: z.string().min(1).max(EVAL_LIMITS.nameMax),
  input_diff: z.string().min(1),
  pr_meta: EvalPrMeta,
  expectations: z.array(EvalExpectationInput).max(EVAL_LIMITS.maxExpectations),
  source_finding_id: z.string().uuid().optional(),
});
export type EvalCaseCreate = z.infer<typeof EvalCaseCreate>;

export const EvalCaseUpdate = z.object({
  name: z.string().min(1).max(EVAL_LIMITS.nameMax),
  input_diff: z.string().min(1),
  pr_meta: EvalPrMeta,
  expectations: z.array(EvalExpectationInput).max(EVAL_LIMITS.maxExpectations),
});
export type EvalCaseUpdate = z.infer<typeof EvalCaseUpdate>;

/** Prefilled data for the "add to eval" dialog, built from a decided finding. */
export const EvalCaseDraft = z.object({
  finding_id: z.string().uuid(),
  agent: z.object({ id: z.string().uuid(), name: z.string() }),
  repo: z.string(),
  pr_number: z.number().int(),
  pr_title: z.string(),
  pr_description: z.string().nullable(),
  input_diff: z.string(),
  expectation: EvalExpectationInput,
  existing_cases: z.array(EvalCase),
});
export type EvalCaseDraft = z.infer<typeof EvalCaseDraft>;

// ---- Results ----
export const EvalResultFinding = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  severity: z.string(),
  category: z.string(),
  title: z.string(),
  matched_expectation_ids: z.array(z.string()),
});
export type EvalResultFinding = z.infer<typeof EvalResultFinding>;

export const EvalDroppedFinding = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  reason: z.string(),
});
export type EvalDroppedFinding = z.infer<typeof EvalDroppedFinding>;

export const EvalTrialResult = z.object({
  case_id: z.string().uuid().nullable(),
  case_name: z.string(),
  expectations: z.array(EvalExpectation),
  trial: z.number().int().min(1),
  status: z.enum(['passed', 'failed', 'error']),
  error: z.string().nullable(),
  grounded: z.array(EvalResultFinding),
  dropped: z.array(EvalDroppedFinding),
  found_expectation_ids: z.array(z.string()),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
});
export type EvalTrialResult = z.infer<typeof EvalTrialResult>;

// ---- Run ----
export const EvalRunStatus = z.enum(['running', 'done', 'failed', 'cancelled']);
export type EvalRunStatus = z.infer<typeof EvalRunStatus>;

export const EvalRunScope = z.enum(['full', 'single_case']);
export type EvalRunScope = z.infer<typeof EvalRunScope>;

const ratio = z.number().min(0).max(1).nullable();

export const EvalRun = z.object({
  id: z.string().uuid(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string().uuid(),
  owner_name: z.string(),
  scope: EvalRunScope,
  case_id: z.string().uuid().nullable(),
  status: EvalRunStatus,
  error: z.string().nullable(),
  started_at: z.string(),
  finished_at: z.string().nullable(),
  trials: z.number().int().min(EVAL_LIMITS.minTrials).max(EVAL_LIMITS.maxTrials),
  agent_version: z.number().int(),
  provider: z.string(),
  model: z.string(),
  strategy: z.string(),
  system_prompt: z.string().optional(),
  skill_version: z.number().int().optional(),
  host_agent_id: z.string().uuid().optional(),
  dataset_version: z.number().int(),
  case_trials_total: z.number().int(),
  case_trials_completed: z.number().int(),
  recall: ratio,
  precision: ratio,
  grounding_pass_rate: ratio,
  invalid_citations: z.number().int(),
  unlabelled: z.number().int(),
  cases_total: z.number().int(),
  cases_passed: z.number().int(),
  cases_error: z.number().int(),
  cost_usd: z.number().nullable(),
  duration_ms: z.number().int().nullable(),
  results: z.array(EvalTrialResult).optional(),
});
export type EvalRun = z.infer<typeof EvalRun>;

export const EvalRunStart = z.object({
  trials: z.number().int().min(EVAL_LIMITS.minTrials).max(EVAL_LIMITS.maxTrials).optional(),
  case_id: z.string().uuid().optional(),
});
export type EvalRunStart = z.infer<typeof EvalRunStart>;
export type EvalRunStartBody = z.input<typeof EvalRunStart>;

export const SkillEvalRunStart = EvalRunStart.extend({
  host_agent_id: z.string().uuid(),
});
export type SkillEvalRunStart = z.infer<typeof SkillEvalRunStart>;
export type SkillEvalRunStartBody = z.input<typeof SkillEvalRunStart>;

export const EvalSkipReason = z.enum([
  'disabled',
  'no_cases',
  'running',
  'too_many_cases',
  'llm_key_missing',
]);
export type EvalSkipReason = z.infer<typeof EvalSkipReason>;

export const EvalRunAllResult = z.object({
  started: z.array(EvalRun),
  skipped: z.array(
    z.object({
      agent_id: z.string().uuid(),
      name: z.string(),
      reason: EvalSkipReason,
    }),
  ),
});
export type EvalRunAllResult = z.infer<typeof EvalRunAllResult>;

// ---- Metrics, comparison, dashboard ----
export const EvalMetrics = z.object({
  recall: ratio,
  precision: ratio,
  grounding_pass_rate: ratio,
  invalid_citations: z.number().int(),
  cases_passed: z.number().int(),
});
export type EvalMetrics = z.infer<typeof EvalMetrics>;

const EvalCaseOutcome = z.enum(['passed', 'failed', 'error']);

export const EvalRunComparison = z.object({
  older: EvalRun,
  newer: EvalRun,
  dataset_differs: z.boolean(),
  shared: z.object({
    cases: z.number().int(),
    older: EvalMetrics,
    newer: EvalMetrics,
  }),
  changed_cases: z.array(
    z.object({
      case_id: z.string().uuid(),
      name: z.string(),
      older: EvalCaseOutcome,
      newer: EvalCaseOutcome,
    }),
  ),
});
export type EvalRunComparison = z.infer<typeof EvalRunComparison>;

export const EvalDashboardAgent = z.object({
  id: z.string().uuid(),
  name: z.string(),
  model: z.string(),
  enabled: z.boolean(),
  cases_total: z.number().int(),
  last_run: EvalRun.nullable(),
  spark: z.array(
    z.object({
      recall: ratio,
      precision: ratio,
      grounding_pass_rate: ratio,
    }),
  ),
});
export type EvalDashboardAgent = z.infer<typeof EvalDashboardAgent>;

export const EvalDashboard = z.object({
  agents: z.array(EvalDashboardAgent),
  recent_runs: z.array(EvalRun),
});
export type EvalDashboard = z.infer<typeof EvalDashboard>;

// ---- Errors ----
export const EvalErrorCode = z.enum([
  'finding_not_decided',
  'agent_missing',
  'no_diff',
  'name_taken',
  'invalid_diff',
  'expectation_out_of_diff',
  'conflicting_expectations',
  'duplicate_expectation',
  'eval_run_in_progress',
  'no_cases',
  'too_many_cases',
  'llm_key_missing',
  'eval_run_not_running',
  'not_comparable',
]);
export type EvalErrorCode = z.infer<typeof EvalErrorCode>;
