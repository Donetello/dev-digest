import { pgTable, uuid, text, integer, jsonb, timestamp, doublePrecision, index } from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { agents } from './agents';
import { pullRequests } from './pulls';

// ============================================================ Observability

export const agentRuns = pgTable('agent_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
  prId: uuid('pr_id').references(() => pullRequests.id, { onDelete: 'set null' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  provider: text('provider'),
  model: text('model'),
  durationMs: integer('duration_ms'),
  tokensIn: integer('tokens_in'),
  tokensOut: integer('tokens_out'),
  /** Run cost in USD, fixed at completion (sum of per-call costs from reviewer-core).
   *  Null on running/failed/cancelled runs, runs that predate this column, and models without a known price. */
  costUsd: doublePrecision('cost_usd'),
  /** `billed`: the provider reported the charged amount; `estimate`: computed from token prices.
   *  Null without a cost and on runs that predate this column (read as an estimate). */
  costSource: text('cost_source', { enum: ['billed', 'estimate'] }),
  status: text('status'),
  /** Failure reason when status='failed' (LLM/API error, timeout, quota, …). */
  error: text('error'),
  source: text('source', { enum: ['local', 'ci'] }).notNull().default('local'),
  findingsCount: integer('findings_count'),
  grounding: text('grounding'),
  /** Review score (0-100) for this run; null on failed/cancelled runs. */
  score: integer('score'),
  /** Findings that tripped the agent's gate (severity ≥ ciFailOn). */
  blockers: integer('blockers'),
  /** The multi-agent run this run is a part of; null for every other run. */
  multiAgentRunId: uuid('multi_agent_run_id').references(() => multiAgentRuns.id, {
    onDelete: 'set null',
  }),
  /** The agent's name at the start of the run; null for runs that predate this column. */
  agentName: text('agent_name'),
}, (t) => ({
  // Run history / active runs of a PR, and "runs of this agent".
  prIdx: index('agent_runs_pr_idx').on(t.prId),
  agentIdx: index('agent_runs_agent_idx').on(t.agentId),
  multiIdx: index('agent_runs_multi_idx').on(t.multiAgentRunId),
}));

/** Whole trace of one run as a SINGLE jsonb document. */
export const runTraces = pgTable('run_traces', {
  runId: uuid('run_id')
    .primaryKey()
    .references(() => agentRuns.id, { onDelete: 'cascade' }),
  trace: jsonb('trace').notNull(),
});

export const multiAgentRuns = pgTable('multi_agent_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  workspaceId: uuid('workspace_id')
    .notNull()
    .references(() => workspaces.id, { onDelete: 'cascade' }),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  ranAt: timestamp('ran_at', { withTimezone: true }).defaultNow().notNull(),
  /** The commit of the PR the agents reviewed. */
  headSha: text('head_sha').notNull(),
}, (t) => ({
  // "Runs of this PR, newest first".
  prIdx: index('multi_agent_runs_pr_idx').on(t.prId, t.ranAt),
}));
