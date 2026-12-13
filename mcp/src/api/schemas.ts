import { z } from 'zod';

// Narrow response schemas, owned by this package: it must not import the shared contracts package (vendor copies have diverged,
// and tsconfig `paths` do not work for `node dist/index.js`). Strip mode: the server may add fields.
// Each schema names its source of truth.

/** ← `Agent`, server/src/vendor/shared/contracts/knowledge.ts. `system_prompt` is deliberately not read. */
export const AgentItem = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});
export type AgentItem = z.infer<typeof AgentItem>;

/** ← `Repo`, server/src/vendor/shared/contracts/platform.ts. */
export const RepoItem = z.object({
  id: z.string(),
  owner: z.string(),
  name: z.string(),
  full_name: z.string(),
});
export type RepoItem = z.infer<typeof RepoItem>;

/** ← `PrMeta`, server/src/vendor/shared/contracts/platform.ts. */
export const PullItem = z.object({
  id: z.string().nullish(),
  number: z.number().int(),
  title: z.string(),
});
export type PullItem = z.infer<typeof PullItem>;

/** ← response of `POST /pulls/:id/review`, server/src/modules/reviews/routes.ts. */
export const StartReviewResponse = z.object({
  pr_id: z.string(),
  runs: z.array(z.object({ run_id: z.string(), agent_id: z.string(), agent_name: z.string() })),
});
export type StartReviewResponse = z.infer<typeof StartReviewResponse>;

export const RunStatus = z.enum(['running', 'done', 'failed', 'cancelled', 'unknown']);
export type RunStatus = z.infer<typeof RunStatus>;

/** ← `RunResultResponse`, server/src/modules/reviews/schemas.ts (`GET /runs/:id/result`). */
export const RunResult = z.object({
  run_id: z.string(),
  status: RunStatus,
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
export type RunResult = z.infer<typeof RunResult>;

/** ← `ConventionList`, server/src/vendor/shared/contracts/knowledge.ts. */
export const ConventionList = z.object({
  candidates: z.array(
    z.object({
      id: z.string(),
      rule: z.string(),
      category: z.string().nullable(),
      evidence_path: z.string(),
      evidence_start_line: z.number().int().nullable(),
      evidence_end_line: z.number().int().nullable(),
      confidence: z.number(),
      accepted: z.boolean(),
      rejected: z.boolean(),
    }),
  ),
  last_scan_at: z.string().nullable(),
});
export type ConventionList = z.infer<typeof ConventionList>;

/** ← `PullRefResponse`, server/src/modules/pulls/schemas.ts (`GET /repos/:id/pulls/:number`; reads only, never syncs). */
export const PullRef = z.object({ id: z.string(), number: z.number().int() });
export type PullRef = z.infer<typeof PullRef>;

/** ← `BlastRadiusResponse`, server/src/modules/blast/schemas.ts (`GET /pulls/:id/blast`). */
export const BlastView = z.object({
  changed_symbols: z.array(z.object({ name: z.string(), file: z.string(), kind: z.string() })),
  downstream: z.array(
    z.object({
      symbol: z.string(),
      callers: z.array(z.object({ name: z.string(), file: z.string(), line: z.number().int() })),
      endpoints_affected: z.array(z.string()),
      crons_affected: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  degraded: z.boolean(),
  reason: z.string().nullable(),
  stats: z.object({
    symbols: z.number().int(),
    callers: z.number().int(),
    endpoints: z.number().int(),
    crons: z.number().int(),
  }),
  indexed_sha: z.string().nullable(),
});
export type BlastView = z.infer<typeof BlastView>;

/** ← error envelope, server/src/app.ts. */
export const ApiErrorBody = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
