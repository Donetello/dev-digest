import { z } from 'zod';
import { FindingRecord, PrBriefStarted, PrBriefState, RunRequest, type PrIntentRecord, type SmartDiffResponse } from '@devdigest/shared';
import type { LearnedFinding, RunResult, SmartDiffView, StoredIntent } from './domain.js';

/** `POST /findings/:id/learn` response. */
export const LearnFindingResponse = z.object({ finding: FindingRecord, memoryId: z.string() });
export type LearnFindingResponse = z.infer<typeof LearnFindingResponse>;

export function toLearnDto({ finding, memoryId }: LearnedFinding): LearnFindingResponse {
  return {
    finding: {
      id: finding.id,
      severity: finding.severity as FindingRecord['severity'],
      category: finding.category as FindingRecord['category'],
      title: finding.title,
      file: finding.file,
      start_line: finding.startLine,
      end_line: finding.endLine,
      rationale: finding.rationale,
      suggestion: finding.suggestion,
      confidence: finding.confidence,
      kind: finding.kind as FindingRecord['kind'],
      trifecta_components: finding.trifectaComponents as FindingRecord['trifecta_components'],
      evidence: null,
      review_id: finding.reviewId,
      accepted_at: finding.acceptedAt?.toISOString() ?? null,
      dismissed_at: finding.dismissedAt?.toISOString() ?? null,
    },
    memoryId,
  };
}

/**
 * Presentation of the PR brief: the service already speaks the contract types of `@devdigest/shared`
 * (the state endpoint is that shape, there is nothing to map), so the schemas are re-exported.
 */
export { PrBriefStarted, PrBriefState };

/**
 * `GET /runs/:id/result` response. Server-side DTO (vendor/shared is do-not-touch).
 * `severity`, `category` and `verdict` are plain strings: they are free text in the DB.
 */
export const RunResultResponse = z.object({
  run_id: z.string().uuid(),
  status: z.enum(['running', 'done', 'failed', 'cancelled', 'unknown']),
  error: z.string().nullable(),
  pr_id: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  repo_full_name: z.string().nullable(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  ran_at: z.string(),
  duration_ms: z.number().int().nullable(),
  review: z
    .object({
      id: z.string(),
      verdict: z.string().nullable(),
      summary: z.string().nullable(),
      score: z.number().int().nullable(),
      findings: z.array(
        z.object({
          id: z.string(),
          severity: z.string(),
          category: z.string(),
          title: z.string(),
          file: z.string(),
          start_line: z.number().int(),
          end_line: z.number().int(),
          rationale: z.string(),
          suggestion: z.string().nullable(),
          confidence: z.number(),
          dismissed: z.boolean(),
        }),
      ),
    })
    .nullable(),
});
export type RunResultResponse = z.infer<typeof RunResultResponse>;

export function toRunResultDto({ run, review }: RunResult): RunResultResponse {
  return {
    run_id: run.id,
    status: run.status,
    error: run.error,
    pr_id: run.prId,
    pr_number: run.prNumber,
    repo_full_name: run.repoFullName,
    agent_id: run.agentId,
    agent_name: run.agentName,
    ran_at: run.ranAt.toISOString(),
    duration_ms: run.durationMs,
    review: review && {
      id: review.id,
      verdict: review.verdict,
      summary: review.summary,
      score: review.score,
      findings: review.findings.map((f) => ({
        id: f.id,
        severity: f.severity,
        category: f.category,
        title: f.title,
        file: f.file,
        start_line: f.startLine,
        end_line: f.endLine,
        rationale: f.rationale,
        suggestion: f.suggestion,
        confidence: f.confidence,
        dismissed: f.dismissed,
      })),
    },
  };
}

/**
 * Body of `POST /pulls/:id/review`, derived from the shared `RunRequest`.
 *
 * `agentId` addresses an `agents` row (uuid primary key): validated here so a
 * malformed id is a 422 at the boundary instead of a failed uuid cast in
 * Postgres. Both fields stay optional and a missing body is treated as `{}` —
 * "neither agentId nor all" is still answered by the service (400).
 */
export const RunReviewBody = z.preprocess(
  // A body-less POST reaches validation as null/undefined, not as `{}`.
  (body) => body ?? {},
  RunRequest.extend({ agentId: z.string().uuid().optional() }),
);
export type RunReviewBody = z.infer<typeof RunReviewBody>;

/**
 * `GET`/`POST /pulls/:id/intent` response: the stored intent (camelCase domain
 * type) as the shared `PrIntentRecord` (snake_case, `updated_at` as ISO text),
 * with `stale` computed by the use case.
 */
export function toPrIntentDto(found: { intent: StoredIntent; stale: boolean }): PrIntentRecord {
  const { intent, stale } = found;
  return {
    pr_id: intent.prId,
    intent: intent.intent,
    in_scope: intent.inScope,
    out_of_scope: intent.outOfScope,
    confidence: intent.confidence,
    sources: intent.sources,
    provider: intent.provider,
    model: intent.model,
    head_sha: intent.headSha,
    stale,
    updated_at: intent.updatedAt.toISOString(),
    cost_usd: intent.costUsd,
  };
}

/** `GET /pulls/:id/smart-diff` response: the grouping as the shared `SmartDiffResponse` (snake_case). */
export function toSmartDiffDto(view: SmartDiffView): SmartDiffResponse {
  return {
    groups: view.groups.map((g) => ({
      role: g.role,
      files: g.files.map((f) => ({
        path: f.path,
        additions: f.additions,
        deletions: f.deletions,
        finding_lines: f.findingLines,
      })),
    })),
    split_suggestion: { too_big: view.split.tooBig, total_lines: view.split.totalLines, proposed_splits: [] },
  };
}
