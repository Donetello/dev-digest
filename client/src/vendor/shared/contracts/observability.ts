import { z } from 'zod';
import { Severity } from './findings.js';

/**
 * A5 — Observability / Multi-agent contracts (L07).
 *
 * These are NEW contracts (A5 owns this file; the barrel re-exports it). They
 * sit alongside A2's `review-api.ts`:
 *   - MultiAgentRunStart   the body of POST /pulls/:id/multi-agent-run
 *   - MultiAgentRunStarted the answer of that route (202)
 *   - MultiAgentRun        the response of GET /multi-agent-runs/:id
 *   - MultiAgentRunSummary one row of GET /repos/:id/multi-agent-runs
 *   - AgentRunEstimate     GET /agents/run-estimates
 *   - AgentColumn          one agent's column in the multi-agent view
 *   - Location             a place in a file where agents have findings, and who disagrees
 *   - AgentStats          per-agent quality aggregates (GET /agents/:id/stats)
 *   - CuratorResult        the cross-session memory curator outcome
 *
 * The single-document run trace itself stays in `contracts/trace.ts` (RunTrace).
 */

// ---------------------------------------------------------------------------
// Multi-Agent Review
// ---------------------------------------------------------------------------

/** The most agents one multi-agent run can have. */
export const MULTI_AGENT_MAX = 8;

/** Body of POST /pulls/:id/multi-agent-run. The order of the ids is the order of the columns. */
export const MultiAgentRunStart = z.object({
  agent_ids: z
    .array(z.string().uuid())
    .min(1)
    .max(MULTI_AGENT_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'agent_ids must be different'),
});
export type MultiAgentRunStart = z.infer<typeof MultiAgentRunStart>;

export const MultiAgentRunStarted = z.object({
  id: z.string(),
  pr_id: z.string(),
  runs: z.array(z.object({ run_id: z.string(), agent_id: z.string(), agent_name: z.string() })),
});
export type MultiAgentRunStarted = z.infer<typeof MultiAgentRunStarted>;

/** Expected duration and cost of one agent; null when its history does not tell. */
export const AgentRunEstimate = z.object({
  agent_id: z.string(),
  duration_ms: z.number().nullable(),
  cost_usd: z.number().nullable(),
  runs_used: z.number().int(),
});
export type AgentRunEstimate = z.infer<typeof AgentRunEstimate>;

/** A finding as surfaced in a multi-agent column. */
export const AgentColumnFinding = z.object({
  id: z.string(),
  review_id: z.string(),
  severity: Severity,
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  rationale: z.string(),
  suggestion: z.string().nullish(),
  confidence: z.number(),
  kind: z.string().nullish(),
  accepted_at: z.string().nullable(),
  dismissed_at: z.string().nullable(),
  /** A learning made from this finding exists. */
  learned: z.boolean(),
});
export type AgentColumnFinding = z.infer<typeof AgentColumnFinding>;

/** One agent's result column in the multi-agent review. */
export const AgentColumn = z.object({
  run_id: z.string(),
  /** Null: the agent was deleted. */
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  provider: z.string().nullable(),
  model: z.string().nullable(),
  status: z.enum(['running', 'done', 'failed', 'cancelled']),
  /** Only of a running column; known from the running process, not stored. */
  phase: z.enum(['preparing', 'reviewing']).nullable(),
  verdict: z.string().nullable(),
  score: z.number().int().nullable(),
  summary: z.string().nullable(),
  duration_ms: z.number().int().nullable(),
  cost_usd: z.number().nullable(),
  error: z.string().nullable(),
  grounding: z.string().nullable(),
  /** Null: there is no result (not done, or the review was deleted). */
  findings: z.array(AgentColumnFinding).nullable(),
});
export type AgentColumn = z.infer<typeof AgentColumn>;

/** One agent's conclusion at a location. */
export const LocationTake = z.object({
  run_id: z.string(),
  agent_name: z.string().nullable(),
  state: z.enum(['flagged', 'did_not_flag', 'no_result', 'running']),
  severity: Severity.nullable(),
  finding_ids: z.array(z.string()),
});
export type LocationTake = z.infer<typeof LocationTake>;

/**
 * A place in one file where at least one agent with a result has a finding.
 * Computed from persisted findings on every read; not stored.
 */
export const Location = z.object({
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int(),
  title: z.string(),
  is_conflict: z.boolean(),
  groups: z.array(z.object({ finding_ids: z.array(z.string()) })),
  takes: z.array(LocationTake),
});
export type Location = z.infer<typeof Location>;

/** Response of GET /multi-agent-runs/:id. */
export const MultiAgentRun = z.object({
  id: z.string(),
  pr_id: z.string(),
  pr_number: z.number().int().nullish(),
  ran_at: z.string(),
  agent_count: z.number().int(),
  status: z.enum(['running', 'finished']),
  head_sha: z.string(),
  head_changed: z.boolean(),
  /** Null until the run is finished. */
  total_duration_ms: z.number().int().nullable(),
  total_cost_usd: z.number().nullable(),
  /** False when the cost of any finished agent run is unknown. */
  cost_complete: z.boolean(),
  columns: z.array(AgentColumn),
  locations: z.array(Location),
});
export type MultiAgentRun = z.infer<typeof MultiAgentRun>;

/** One row of GET /repos/:id/multi-agent-runs. */
export const MultiAgentRunSummary = MultiAgentRun.pick({
  id: true,
  pr_id: true,
  pr_number: true,
  ran_at: true,
  status: true,
  agent_count: true,
  total_duration_ms: true,
  total_cost_usd: true,
  cost_complete: true,
});
export type MultiAgentRunSummary = z.infer<typeof MultiAgentRunSummary>;

// ---------------------------------------------------------------------------
// Per-agent Stats (GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** A single (date, value) point for a sparkline/trend. */
export const StatPoint = z.object({ label: z.string(), value: z.number() });
export type StatPoint = z.infer<typeof StatPoint>;

export const AgentStats = z.object({
  agent_id: z.string(),
  agent_name: z.string(),
  runs: z.number().int(),
  findings_total: z.number().int(),
  /** accept-rate is the headline quality signal. 0..1 over acted findings. */
  accepted: z.number().int(),
  dismissed: z.number().int(),
  pending: z.number().int(),
  accept_rate: z.number().nullable(),
  dismiss_rate: z.number().nullable(),
  avg_findings_per_run: z.number().nullable(),
  total_cost_usd: z.number().nullable(),
  avg_cost_usd: z.number().nullable(),
  avg_latency_ms: z.number().nullable(),
  findings_by_severity: z.object({
    CRITICAL: z.number().int(),
    WARNING: z.number().int(),
    SUGGESTION: z.number().int(),
  }),
  /** recent runs for a small trend chart (oldest→newest). */
  trend: z.array(StatPoint),
});
export type AgentStats = z.infer<typeof AgentStats>;

// ---------------------------------------------------------------------------
// Cross-session memory curator
// ---------------------------------------------------------------------------

/** A merge the curator performed (or would perform in dry-run). */
export const CuratorMerge = z.object({
  kept_id: z.string(),
  merged_ids: z.array(z.string()),
  content: z.string(),
  similarity: z.number(),
});
export type CuratorMerge = z.infer<typeof CuratorMerge>;

export const CuratorResult = z.object({
  scanned: z.number().int(),
  merges: z.array(CuratorMerge),
  removed: z.number().int(),
  dry_run: z.boolean(),
});
export type CuratorResult = z.infer<typeof CuratorResult>;
