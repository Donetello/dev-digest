import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  jsonb,
  timestamp,
  doublePrecision,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { workspaces } from './core';
import { repos } from './repos';
import { agents } from './agents';
import { agentRuns } from './runs';

export const ciInstallations = pgTable(
  'ci_installations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id').references(() => repos.id, { onDelete: 'set null' }),
    repo: text('repo').notNull(),
    /** Fixed at the first export: the file name of the manifest in the repository. */
    slug: text('slug').notNull(),
    targetType: text('target_type', { enum: ['gha', 'circle', 'jenkins', 'cli'] }).notNull(),
    agentVersion: integer('agent_version').notNull(),
    workflowVersion: integer('workflow_version').notNull(),
    triggers: jsonb('triggers').$type<string[]>().notNull(),
    postAs: text('post_as', { enum: ['github_review', 'pr_comment', 'none'] }).notNull(),
    workflowYaml: text('workflow_yaml').notNull(),
    workflowEdited: boolean('workflow_edited').notNull().default(false),
    prUrl: text('pr_url'),
    installedAt: timestamp('installed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  // The unique indexes also serve the FKs they lead with (agent_id, workspace_id).
  (t) => ({
    agentRepoUq: uniqueIndex('ci_installations_agent_repo_uq').on(t.agentId, t.repo),
    repoSlugUq: uniqueIndex('ci_installations_ws_repo_slug_uq').on(t.workspaceId, t.repo, t.slug),
    repoIdx: index('ci_installations_repo_idx').on(t.repoId),
  }),
);

export const ciRuns = pgTable(
  'ci_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ciInstallationId: uuid('ci_installation_id').references(() => ciInstallations.id, {
      onDelete: 'set null',
    }),
    agentId: uuid('agent_id').references(() => agents.id, { onDelete: 'set null' }),
    agentRunId: uuid('agent_run_id').references(() => agentRuns.id, { onDelete: 'set null' }),
    repo: text('repo').notNull(),
    agentSlug: text('agent_slug').notNull(),
    agentName: text('agent_name').notNull(),
    agentVersion: integer('agent_version'),
    prNumber: integer('pr_number').notNull(),
    headSha: text('head_sha').notNull(),
    githubRunId: text('github_run_id').notNull(),
    runAttempt: integer('run_attempt').notNull(),
    ranAt: timestamp('ran_at', { withTimezone: true }).notNull(),
    status: text('status', { enum: ['succeeded', 'no_findings', 'failed'] }).notNull(),
    verdict: text('verdict', { enum: ['comment', 'request_changes'] }),
    error: text('error'),
    critical: integer('critical').notNull().default(0),
    warning: integer('warning').notNull().default(0),
    suggestion: integer('suggestion').notNull().default(0),
    durationMs: integer('duration_ms').notNull(),
    costUsd: doublePrecision('cost_usd'),
    githubUrl: text('github_url').notNull(),
  },
  (t) => ({
    runUq: uniqueIndex('ci_runs_run_uq').on(
      t.workspaceId,
      t.repo,
      t.githubRunId,
      t.runAttempt,
      t.agentSlug,
    ),
    wsRanIdx: index('ci_runs_ws_ran_idx').on(t.workspaceId, t.ranAt),
    installationIdx: index('ci_runs_installation_idx').on(t.ciInstallationId),
    agentIdx: index('ci_runs_agent_idx').on(t.agentId),
    agentRunIdx: index('ci_runs_agent_run_idx').on(t.agentRunId),
  }),
);
