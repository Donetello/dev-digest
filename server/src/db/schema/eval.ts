import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core';
import type { EvalExpectation } from '@devdigest/shared';
import { now } from './_shared';
import { workspaces } from './core';
import { pullRequests } from './pulls';
import { agents } from './agents';
import { skills } from './skills';
import { findings } from './reviews';

// Element shapes of the jsonb columns below. `$type` is TypeScript-only (no SQL change). They are
// declared here because `db/` must not import `modules/`; the eval domain types are structurally
// identical, and the repository mapping is type-checked against them (no casts).
type PrMetaJson = { title: string; description: string | null };
type CaseSnapshotJson = {
  id: string;
  revision: number;
  name: string;
  input_diff: string;
  pr_meta: PrMetaJson;
  expectations: EvalExpectation[];
};
type ResultFindingJson = {
  file: string;
  start_line: number;
  end_line: number;
  severity: string;
  category: string;
  title: string;
  matched_expectation_ids: string[];
};
type DroppedJson = {
  file: string;
  start_line: number;
  end_line: number;
  title: string;
  reason: string;
};

// ============================================================ Eval / Conformance / Compose

// Owner of a case / dataset / run = exactly one of agent_id, skill_id (CHECK below).
// Cases and results keep `case_id` WITHOUT a foreign key: a case may be deleted
// while its past results stay readable.

export const evalCases = pgTable(
  'eval_cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    inputDiff: text('input_diff').notNull(),
    prMeta: jsonb('pr_meta').$type<PrMetaJson>().notNull(),
    expectations: jsonb('expectations').$type<EvalExpectation[]>().notNull(),
    sourceKind: text('source_kind', { enum: ['finding', 'manual'] }).notNull(),
    // SET NULL: deleting the PR (cascade to findings) keeps the case (AC-14).
    sourceFindingId: uuid('source_finding_id').references(() => findings.id, {
      onDelete: 'set null',
    }),
    sourceRepo: text('source_repo'),
    sourcePrNumber: integer('source_pr_number'),
    revision: integer('revision').notNull().default(1),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    ownerCheck: check('eval_cases_one_owner', sql`num_nonnulls(${t.agentId}, ${t.skillId}) = 1`),
    wsIdx: index('eval_cases_ws_idx').on(t.workspaceId),
    agentIdx: index('eval_cases_agent_idx').on(t.agentId),
    skillIdx: index('eval_cases_skill_idx').on(t.skillId),
    findingIdx: index('eval_cases_finding_idx').on(t.sourceFindingId),
    agentName: uniqueIndex('eval_cases_agent_name_uq')
      .on(t.agentId, sql`lower(${t.name})`)
      .where(sql`${t.agentId} IS NOT NULL`),
    skillName: uniqueIndex('eval_cases_skill_name_uq')
      .on(t.skillId, sql`lower(${t.name})`)
      .where(sql`${t.skillId} IS NOT NULL`),
  }),
);

export const evalDatasets = pgTable(
  'eval_datasets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(0),
  },
  (t) => ({
    ownerCheck: check('eval_datasets_one_owner', sql`num_nonnulls(${t.agentId}, ${t.skillId}) = 1`),
    agentUq: uniqueIndex('eval_datasets_agent_uq').on(t.agentId),
    skillUq: uniqueIndex('eval_datasets_skill_uq').on(t.skillId),
  }),
);

export const evalRuns = pgTable(
  'eval_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'cascade' }),
    // The agent that hosted a skill run; SET NULL when that agent is deleted.
    hostAgentId: uuid('host_agent_id').references(() => agents.id, { onDelete: 'set null' }),
    ownerName: text('owner_name').notNull(),
    scope: text('scope', { enum: ['full', 'single_case'] }).notNull(),
    caseId: uuid('case_id'),
    status: text('status', { enum: ['running', 'done', 'failed', 'cancelled'] }).notNull(),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    trials: integer('trials').notNull(),
    agentVersion: integer('agent_version').notNull(),
    skillVersion: integer('skill_version'),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    strategy: text('strategy').notNull(),
    systemPrompt: text('system_prompt').notNull(),
    datasetVersion: integer('dataset_version').notNull(),
    casesSnapshot: jsonb('cases_snapshot').$type<CaseSnapshotJson[]>().notNull(),
    caseTrialsTotal: integer('case_trials_total').notNull(),
    caseTrialsCompleted: integer('case_trials_completed').notNull().default(0),
    recall: doublePrecision('recall'),
    precision: doublePrecision('precision'),
    groundingPassRate: doublePrecision('grounding_pass_rate'),
    invalidCitations: integer('invalid_citations').notNull().default(0),
    unlabelled: integer('unlabelled').notNull().default(0),
    casesTotal: integer('cases_total').notNull().default(0),
    casesPassed: integer('cases_passed').notNull().default(0),
    casesError: integer('cases_error').notNull().default(0),
    costUsd: doublePrecision('cost_usd'),
    durationMs: integer('duration_ms'),
  },
  (t) => ({
    ownerCheck: check('eval_runs_one_owner', sql`num_nonnulls(${t.agentId}, ${t.skillId}) = 1`),
    wsIdx: index('eval_runs_ws_scope_started_idx').on(t.workspaceId, t.scope, t.startedAt),
    agentIdx: index('eval_runs_agent_scope_started_idx').on(t.agentId, t.scope, t.startedAt),
    skillIdx: index('eval_runs_skill_scope_started_idx').on(t.skillId, t.scope, t.startedAt),
    hostIdx: index('eval_runs_host_agent_idx').on(t.hostAgentId),
    statusIdx: index('eval_runs_status_idx').on(t.status),
  }),
);

export const evalCaseResults = pgTable(
  'eval_case_results',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    runId: uuid('run_id')
      .notNull()
      .references(() => evalRuns.id, { onDelete: 'cascade' }),
    caseId: uuid('case_id').notNull(),
    caseRevision: integer('case_revision').notNull(),
    trial: integer('trial').notNull(),
    status: text('status', { enum: ['passed', 'failed', 'error'] }).notNull(),
    error: text('error'),
    grounded: jsonb('grounded').$type<ResultFindingJson[]>().notNull(),
    dropped: jsonb('dropped').$type<DroppedJson[]>().notNull(),
    foundExpectationIds: jsonb('found_expectation_ids').$type<string[]>().notNull(),
    returned: integer('returned').notNull().default(0),
    mustFindTotal: integer('must_find_total').notNull().default(0),
    mustFindFound: integer('must_find_found').notNull().default(0),
    tp: integer('tp').notNull().default(0),
    violations: integer('violations').notNull().default(0),
    unlabelled: integer('unlabelled').notNull().default(0),
    durationMs: integer('duration_ms'),
    costUsd: doublePrecision('cost_usd'),
    finishedAt: timestamp('finished_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    runIdx: index('eval_case_results_run_idx').on(t.runId),
    caseIdx: index('eval_case_results_case_finished_idx').on(t.caseId, t.finishedAt),
  }),
);

export const conformanceChecks = pgTable('conformance_checks', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  specId: text('spec_id').notNull(),
  completenessPct: doublePrecision('completeness_pct'),
  items: jsonb('items'),
});

export const composedReviews = pgTable('composed_reviews', {
  id: uuid('id').primaryKey().defaultRandom(),
  prId: uuid('pr_id')
    .notNull()
    .references(() => pullRequests.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  verdict: text('verdict'),
  postedAt: timestamp('posted_at', { withTimezone: true }),
  githubReviewId: text('github_review_id'),
});
