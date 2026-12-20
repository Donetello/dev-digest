import { z } from 'zod';
import {
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseList,
  EvalCaseUpdate,
  EvalExpectationInput,
  EvalOwnerKind,
  EvalDashboard,
  EvalRun,
  EvalRunAllResult,
  EvalRunComparison,
  EvalRunStart,
  SkillEvalRunStart,
} from '@devdigest/shared';
import type { CaseView, RunRecord } from './domain/types.js';
import type { DashboardView, RunComparison, RunDetail } from './read-service.js';
import type { RunAllResult } from './run-service.js';
import type { CaseDraft } from './service.js';

export {
  EvalCase,
  EvalCaseCreate,
  EvalCaseDraft,
  EvalCaseList,
  EvalCaseUpdate,
  EvalExpectationInput,
  EvalRun,
  EvalRunAllResult,
  EvalRunComparison,
  EvalDashboard,
};

export const EvalRunsQuery = z.object({
  owner_kind: EvalOwnerKind,
  owner_id: z.string().uuid(),
  since: z.string().datetime({ offset: true }).optional(),
});
export const EvalRunListResponse = z.array(EvalRun);
export const EvalCompareQuery = z.object({ a: z.string().uuid(), b: z.string().uuid() });

/** A POST without a body arrives as `undefined`; `schema.default({})` does not cover that. */
const optionalBody = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((b) => b ?? {}, schema);

export const EvalCasesQuery = z.object({ owner_kind: EvalOwnerKind, owner_id: z.string().uuid() });
export const EvalRunStartBody = optionalBody(EvalRunStart);
export const SkillEvalRunStartBody = SkillEvalRunStart;
export const EmptyBody = optionalBody(z.object({}));

type EvalCaseDto = z.infer<typeof EvalCase>;
type EvalRunDto = z.infer<typeof EvalRun>;

export function toCaseDto(v: CaseView): EvalCaseDto {
  const c = v.case;
  const r = v.lastResult;
  return {
    id: c.id,
    owner_kind: c.owner.kind,
    owner_id: c.owner.id,
    name: c.name,
    input_diff: c.inputDiff,
    pr_meta: c.prMeta,
    expectations: c.expectations,
    source: {
      kind: c.source.kind,
      ...(c.source.findingId ? { finding_id: c.source.findingId } : {}),
      ...(c.source.repo ? { repo: c.source.repo } : {}),
      ...(c.source.prNumber !== null ? { pr_number: c.source.prNumber } : {}),
      available: v.sourceAvailable,
    },
    last_result: {
      status: r.status,
      expected: r.expected,
      got: r.got,
      ran_at: r.ranAt ? r.ranAt.toISOString() : null,
      duration_ms: r.durationMs,
      cost_usd: r.costUsd,
      error: r.error,
    },
    created_at: c.createdAt.toISOString(),
    updated_at: c.updatedAt.toISOString(),
  };
}

export function toCaseListDto(list: { cases: CaseView[]; datasetVersion: number }) {
  return { cases: list.cases.map(toCaseDto), dataset_version: list.datasetVersion };
}

export function toDraftDto(d: CaseDraft): z.infer<typeof EvalCaseDraft> {
  return {
    finding_id: d.findingId,
    agent: d.agent,
    repo: d.repo,
    pr_number: d.prNumber,
    pr_title: d.prTitle,
    pr_description: d.prDescription,
    input_diff: d.inputDiff,
    expectation: d.expectation,
    existing_cases: d.existingCases.map(toCaseDto),
  };
}

export function toRunAllDto(r: RunAllResult): z.infer<typeof EvalRunAllResult> {
  return {
    started: r.started.map(toRunDto),
    skipped: r.skipped.map((s) => ({ agent_id: s.agentId, name: s.name, reason: s.reason })),
  };
}

/** A run without `system_prompt` and `results` (list, dashboard). */
export function toRunSummaryDto(r: RunRecord): EvalRunDto {
  const { system_prompt: _prompt, ...rest } = toRunDto(r);
  return rest;
}

/** One run with its prompt and its trial results (names and expectations come from the run's snapshot). */
export function toRunDetailDto(d: RunDetail): EvalRunDto {
  const byCase = new Map(d.run.casesSnapshot.map((c, i) => [c.id, { c, i }]));
  const results = d.results
    .slice()
    .sort((a, b) => (byCase.get(a.caseId)?.i ?? 1e9) - (byCase.get(b.caseId)?.i ?? 1e9) || a.trial - b.trial)
    .map((r) => {
      const snap = byCase.get(r.caseId)?.c;
      return {
        case_id: r.caseId,
        case_name: snap?.name ?? '',
        expectations: snap?.expectations ?? [],
        trial: r.trial,
        status: r.status,
        error: r.error,
        grounded: r.grounded,
        dropped: r.dropped,
        found_expectation_ids: r.foundExpectationIds,
        duration_ms: r.durationMs,
        cost_usd: r.costUsd,
      };
    });
  return { ...toRunDto(d.run), results };
}

/** Both runs keep `system_prompt` (the Compare modal diffs them), never `results`. */
export function toComparisonDto(c: RunComparison): z.infer<typeof EvalRunComparison> {
  return {
    older: toRunDto(c.older),
    newer: toRunDto(c.newer),
    dataset_differs: c.dataset_differs,
    shared: c.shared,
    changed_cases: c.changed_cases,
  };
}

export function toDashboardDto(d: DashboardView): z.infer<typeof EvalDashboard> {
  return {
    agents: d.agents.map((a) => ({
      id: a.id,
      name: a.name,
      model: a.model,
      enabled: a.enabled,
      cases_total: a.casesTotal,
      last_run: a.lastRun ? toRunSummaryDto(a.lastRun) : null,
      spark: a.spark.map((r) => ({
        recall: r.recall,
        precision: r.precision,
        grounding_pass_rate: r.groundingPassRate,
      })),
    })),
    recent_runs: d.recentRuns.map(toRunSummaryDto),
  };
}

export function toRunDto(r: RunRecord): EvalRunDto {
  return {
    id: r.id,
    owner_kind: r.owner.kind,
    owner_id: r.owner.id,
    owner_name: r.ownerName,
    scope: r.scope,
    case_id: r.caseId,
    status: r.status,
    error: r.error,
    started_at: r.startedAt.toISOString(),
    finished_at: r.finishedAt ? r.finishedAt.toISOString() : null,
    trials: r.trials,
    agent_version: r.agentVersion,
    provider: r.provider,
    model: r.model,
    strategy: r.strategy,
    system_prompt: r.systemPrompt,
    ...(r.skillVersion !== null ? { skill_version: r.skillVersion } : {}),
    ...(r.hostAgentId ? { host_agent_id: r.hostAgentId } : {}),
    dataset_version: r.datasetVersion,
    case_trials_total: r.caseTrialsTotal,
    case_trials_completed: r.caseTrialsCompleted,
    recall: r.recall,
    precision: r.precision,
    grounding_pass_rate: r.groundingPassRate,
    invalid_citations: r.invalidCitations,
    unlabelled: r.unlabelled,
    cases_total: r.casesTotal,
    cases_passed: r.casesPassed,
    cases_error: r.casesError,
    cost_usd: r.costUsd,
    duration_ms: r.durationMs,
  };
}
