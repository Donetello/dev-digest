import { z } from 'zod';
import { RunRequest, type PrIntentRecord, type SmartDiffResponse } from '@devdigest/shared';
import type { SmartDiffView, StoredIntent } from './domain.js';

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
