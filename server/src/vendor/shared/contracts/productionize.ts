import { z } from 'zod';
import { Severity } from './findings.js';

/**
 * A6 — Productionize contracts (L08).
 *
 * NEW file (A6 owns it; the barrel re-exports it). Covers:
 *   - PluginBundle / InstalledPlugin   POST /plugins/export, /plugins/import, GET /plugins
 *   - AgentPerf / AgentStats           GET /agents/performance, GET /agents/:id/stats
 *   - Digest / DigestSettings          Weekly Digest (settings + cron-built rows)
 *
 * Nothing here mutates an existing contract — these sit alongside A2's
 * `review-api.ts` and A5's `observability.ts`.
 */

// ---------------------------------------------------------------------------
// Plugin export / import  (.devdigest-plugin/ bundle)
// ---------------------------------------------------------------------------

/** An exported skill (config only — no DB ids; round-trippable). */
export const PluginSkill = z.object({
  name: z.string(),
  description: z.string(),
  type: z.enum(['rubric', 'convention', 'security', 'custom']),
  source: z.enum(['manual', 'imported_url', 'extracted', 'community']),
  body: z.string(),
  enabled: z.boolean(),
  evidence_files: z.array(z.string()).nullish(),
});
export type PluginSkill = z.infer<typeof PluginSkill>;

/** An exported agent. `skills` references PluginSkill.name within the bundle. */
export const PluginAgent = z.object({
  name: z.string(),
  description: z.string(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']),
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  enabled: z.boolean(),
  /** Names of skills (in this bundle) linked to the agent, in order. */
  skills: z.array(z.string()),
});
export type PluginAgent = z.infer<typeof PluginAgent>;

/** An exported eval case. `owner_ref` ties it to an agent or skill by name. */
export const PluginEvalCase = z.object({
  name: z.string(),
  owner_kind: z.enum(['skill', 'agent']),
  owner_ref: z.string(),
  input_diff: z.string().nullish(),
  input_files: z.unknown().nullish(),
  input_meta: z.unknown().nullish(),
  expected_output: z.unknown().nullish(),
  notes: z.string().nullish(),
});
export type PluginEvalCase = z.infer<typeof PluginEvalCase>;

/** An exported convention (house-rule). */
export const PluginConvention = z.object({
  rule: z.string(),
  evidence_path: z.string().nullish(),
  evidence_snippet: z.string().nullish(),
  confidence: z.number().nullish(),
  accepted: z.boolean(),
});
export type PluginConvention = z.infer<typeof PluginConvention>;

export const PluginManifest = z.object({
  name: z.string(),
  version: z.string(),
  format: z.literal('devdigest-plugin/v1'),
  exported_at: z.string(),
  description: z.string().nullish(),
  counts: z.object({
    agents: z.number().int(),
    skills: z.number().int(),
    eval_cases: z.number().int(),
    conventions: z.number().int(),
  }),
});
export type PluginManifest = z.infer<typeof PluginManifest>;

/** The whole `.devdigest-plugin/` bundle as one JSON document. */
export const PluginBundle = z.object({
  manifest: PluginManifest,
  agents: z.array(PluginAgent),
  skills: z.array(PluginSkill),
  eval_cases: z.array(PluginEvalCase),
  conventions: z.array(PluginConvention),
});
export type PluginBundle = z.infer<typeof PluginBundle>;

/** Request body for POST /plugins/export. */
export const PluginExportRequest = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  /** Limit export to a subset of agent ids (default: all). */
  agent_ids: z.array(z.string()).optional(),
});
export type PluginExportRequest = z.infer<typeof PluginExportRequest>;

/** Request body for POST /plugins/import. */
export const PluginImportRequest = z.object({
  bundle: PluginBundle,
  /** 'merge' keeps existing items; 'replace' is reserved (merge is the default). */
  mode: z.enum(['merge', 'replace']).default('merge').optional(),
});
export type PluginImportRequest = z.infer<typeof PluginImportRequest>;

/** A row in `installed_plugins` (GET /plugins). */
export const InstalledPlugin = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().nullable(),
  source: z.string().nullable(),
  installed_at: z.string(),
  enabled: z.boolean(),
});
export type InstalledPlugin = z.infer<typeof InstalledPlugin>;

/** Result of an import: what was created + the installed_plugins row. */
export const PluginImportResult = z.object({
  installed: InstalledPlugin,
  created: z.object({
    agents: z.number().int(),
    skills: z.number().int(),
    eval_cases: z.number().int(),
    conventions: z.number().int(),
  }),
});
export type PluginImportResult = z.infer<typeof PluginImportResult>;

// ---------------------------------------------------------------------------
// Agent Performance  (GET /agents/performance, GET /agents/:id/stats)
// ---------------------------------------------------------------------------

/** Where the cost of a run comes from: the amount the provider charged, or a DevDigest estimate. */
export const CostSource = z.enum(['billed', 'estimate']);
export type CostSource = z.infer<typeof CostSource>;

/** The period as it was applied: `from` inclusive, `to` exclusive; no `to` means until now. */
export const PerfPeriod = z.object({ from: z.string(), to: z.string().nullable() });
export type PerfPeriod = z.infer<typeof PerfPeriod>;

/** Numbers of a set of runs. The dashboard and an agent's Stats tab get them from one function. */
export const PerfTotals = z.object({
  /** Runs that ended: done + failed + cancelled. */
  runs: z.number().int(),
  failed: z.number().int(),
  cancelled: z.number().int(),
  ci: z.number().int(),
  /** Null when no counted run has a recorded cost. */
  total_cost_usd: z.number().nullable(),
  /** The part of the total that the provider reported as charged; the rest is an estimate. */
  billed_cost_usd: z.number(),
  runs_with_cost: z.number().int(),
  /** Of `runs_with_cost`: the ones whose cost the provider reported. */
  runs_billed: z.number().int(),
  avg_cost_usd: z.number().nullable(),
  avg_duration_ms: z.number().nullable(),
  /** Stored findings; CI runs keep only counts and are not in it. */
  findings: z.number().int(),
  accepted: z.number().int(),
  dismissed: z.number().int(),
  /** accepted / (accepted + dismissed), 0..1; null without a decision. */
  accept_rate: z.number().nullable(),
  /** There are decisions, but too few to rank by. */
  small_sample: z.boolean(),
  last_run_at: z.string().nullable(),
});
export type PerfTotals = z.infer<typeof PerfTotals>;

export const AgentPerfRow = PerfTotals.extend({
  /** Stable key of the row: the agent's id, or a key made of the name of a deleted agent. */
  key: z.string(),
  /** Null when the agent was deleted. */
  agent_id: z.string().nullable(),
  /** Null for a deleted agent whose name was not recorded. */
  agent_name: z.string().nullable(),
});
export type AgentPerfRow = z.infer<typeof AgentPerfRow>;

/** One part of the total cost. `label` is null when the name is not known. */
export const PerfCostSegment = z.object({
  key: z.string(),
  label: z.string().nullable(),
  cost_usd: z.number(),
  /** `mixed`: some of its runs were billed, the others estimated. */
  source: z.enum(['billed', 'estimate', 'mixed']),
});
export type PerfCostSegment = z.infer<typeof PerfCostSegment>;

/** Response of GET /agents/performance. */
export const AgentPerf = z.object({
  period: PerfPeriod,
  /** Decisions an agent needs before its accept rate is ranked. */
  min_decisions: z.number().int(),
  totals: PerfTotals,
  /** Total cost of the equally long period before; null when it has no recorded cost. */
  previous_cost_usd: z.number().nullable(),
  /** Runs per equal part of the period, oldest first. */
  runs_trend: z.array(z.number().int()),
  most_active: z
    .object({
      agent_id: z.string().nullable(),
      agent_name: z.string().nullable(),
      runs: z.number().int(),
      /** Other agents with the same number of runs. */
      tied_with: z.number().int(),
    })
    .nullable(),
  agents: z.array(AgentPerfRow),
  cost_by_agent: z.array(PerfCostSegment),
  cost_by_model: z.array(PerfCostSegment),
  /** The latest run that ended, in any period; null when there never was one. */
  latest_run_at: z.string().nullable(),
});
export type AgentPerf = z.infer<typeof AgentPerf>;

/** One run in an agent's history. */
export const AgentStatsRun = z.object({
  id: z.string(),
  ran_at: z.string(),
  status: z.string().nullable(),
  source: z.enum(['local', 'ci']),
  model: z.string().nullable(),
  duration_ms: z.number().nullable(),
  tokens_in: z.number().nullable(),
  tokens_out: z.number().nullable(),
  cost_usd: z.number().nullable(),
  /** Null when there is no cost. */
  cost_source: CostSource.nullable(),
  findings: z.number().int().nullable(),
  repo_id: z.string().nullable(),
  pr_number: z.number().int().nullable(),
  github_url: z.string().nullable(),
});
export type AgentStatsRun = z.infer<typeof AgentStatsRun>;

/** Response of GET /agents/:id/stats. */
export const AgentStats = z.object({
  period: PerfPeriod,
  min_decisions: z.number().int(),
  totals: PerfTotals,
  latest_run_at: z.string().nullable(),
  findings_by_severity: z.array(z.object({ key: z.string(), count: z.number().int() })),
  findings_by_category: z.array(z.object({ key: z.string(), count: z.number().int() })),
  /** The newest runs of the period; `totals.runs` says how many there are. */
  history: z.array(AgentStatsRun),
});
export type AgentStats = z.infer<typeof AgentStats>;

// re-export Severity-adjacent helper to keep the import surface tidy
export { Severity };

// ---------------------------------------------------------------------------
// Weekly Digest
// ---------------------------------------------------------------------------

/** A persisted digest row (one period summary). */
export const Digest = z.object({
  id: z.string(),
  period_start: z.string().nullable(),
  period_end: z.string().nullable(),
  body_md: z.string().nullable(),
  delivered_to: z.string().nullable(),
});
export type Digest = z.infer<typeof Digest>;

/** Request body for POST /digest/run (build now). */
export const DigestRunRequest = z.object({
  /** ISO range; defaults to the last 7 days. */
  period_start: z.string().optional(),
  period_end: z.string().optional(),
});
export type DigestRunRequest = z.infer<typeof DigestRunRequest>;
