import { z } from 'zod';
import { Verdict, Finding } from './findings.js';
import { Conformance, CiFailOn } from './knowledge.js';
import { RunTrace } from './trace.js';

/**
 * A4 — Eval / CI / Compose / Conformance API contracts (L06).
 *
 * These EXTEND the barrel; they do not modify existing contract files. The base
 * `EvalRun`, `EvalCase`, `EvalOwnerKind`, `Conformance` live in `knowledge.ts`;
 * here we add the *API-facing* request/response shapes (records persisted in
 * `eval_runs`, `composed_reviews`, `ci_installations`, `ci_runs`,
 * `conformance_checks`) plus the eval-dashboard aggregate.
 */

// ===========================================================================
// Compose Review
// ===========================================================================

export const ComposeReviewInput = z.object({
  /** Finding ids to fold into the draft (optional — body may be hand-written). */
  finding_ids: z.array(z.string()).default([]),
  /** Editable markdown body. If omitted, the server composes one from findings. */
  body: z.string().nullish(),
  verdict: Verdict.default('comment'),
  /** When true, attach selected findings as inline comments (path+line+body). */
  inline_comments: z.boolean().default(false),
});
export type ComposeReviewInput = z.infer<typeof ComposeReviewInput>;
/** Caller-facing input type — `.default()` fields stay optional (web hooks). */
export type ComposeReviewInputBody = z.input<typeof ComposeReviewInput>;

/** A persisted composed review (mirrors the `composed_reviews` row). */
export const ComposedReview = z.object({
  id: z.string(),
  pr_id: z.string(),
  body: z.string(),
  verdict: Verdict.nullable(),
  posted_at: z.string().nullable(),
  github_review_id: z.string().nullable(),
});
export type ComposedReview = z.infer<typeof ComposedReview>;

/** A preview (no GitHub side-effect) of what would be posted. */
export const ComposeReviewPreview = z.object({
  body: z.string(),
  verdict: Verdict,
  inline_comments: z.array(
    z.object({ path: z.string(), line: z.number().int(), body: z.string() }),
  ),
});
export type ComposeReviewPreview = z.infer<typeof ComposeReviewPreview>;

// ===========================================================================
// Export-to-CI + CI Runs
// ===========================================================================

export const CI_BRANCH = 'devdigest/ci';
export const CI_WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';
export const CI_RUNNER_PATH = '.devdigest/runner/index.cjs';
export const CI_ARTIFACT_NAME = 'devdigest-result'; // file: devdigest-result.json

export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export type CiTarget = z.infer<typeof CiTarget>;
export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export type CiTrigger = z.infer<typeof CiTrigger>;
export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export type CiPostAs = z.infer<typeof CiPostAs>;
export const CiSlug = z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export type CiSlug = z.infer<typeof CiSlug>;

const Sha40 = z.string().regex(/^[0-9a-f]{40}$/);
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const Int = z.number().int();
const Count = Int.nonnegative();

export const CiSkillRef = z.object({ slug: CiSlug, version: Int.positive() }).strict();
export type CiSkillRef = z.infer<typeof CiSkillRef>;

/**
 * AgentManifest — the agent contract shared by the studio (which writes
 * `.devdigest/agents/<slug>.yaml`) and the agent-runner (which reads it).
 * `skills` resolve to `.devdigest/skills/<agent-slug>/<skill-slug>.md`.
 */
export const AgentManifest = z
  .object({
    schema_version: z.literal(1),
    slug: CiSlug,
    name: z.string().min(1).max(200),
    agent_version: Int.positive(),
    provider: z.literal('openrouter'),
    model: z.string().min(1),
    system_prompt: z.string(),
    skills: z.array(CiSkillRef),
    strategy: z.enum(['auto', 'single-pass', 'map-reduce']),
    ci_fail_on: CiFailOn,
    content_hash: Sha256,
  })
  .strict();
export type AgentManifest = z.infer<typeof AgentManifest>;

/** sha256 of this text = content_hash. skillTexts: file contents in manifest order. */
export function manifestHashInput(m: Omit<AgentManifest, 'content_hash'>, skillTexts: string[]): string {
  return JSON.stringify([
    m.schema_version,
    m.slug,
    m.name,
    m.agent_version,
    m.provider,
    m.model,
    m.system_prompt,
    m.skills.map((s) => [s.slug, s.version]),
    m.strategy,
    m.ci_fail_on,
    skillTexts,
  ]);
}

export const CiRunStatus = z.enum(['succeeded', 'no_findings', 'failed']);
export type CiRunStatus = z.infer<typeof CiRunStatus>;
export const CiVerdict = z.enum(['comment', 'request_changes']);
export type CiVerdict = z.infer<typeof CiVerdict>;

export const CiRunner = z
  .object({
    version: z.string().max(50),
    node: z.string().max(50),
    dependencies: z.record(z.string().max(50)),
  })
  .strict();
export type CiRunner = z.infer<typeof CiRunner>;

export const CiAgentResult = z
  .object({
    slug: CiSlug,
    name: z.string().max(200),
    manifest_schema_version: Int.nullable(),
    agent_version: Int.nullable(),
    content_hash: Sha256.nullable(),
    content_hash_matches: z.boolean().nullable(),
    skills: z.array(CiSkillRef).max(100),
    model: z.string().max(200).nullable(),
    status: CiRunStatus,
    error: z.string().max(500).nullable(),
    verdict: CiVerdict.nullable(),
    critical: Count,
    warning: Count,
    suggestion: Count,
    blockers: Count,
    score: Int.nullable(),
    grounding: z.string().max(50).nullable(),
    tokens_in: Count,
    tokens_out: Count,
    cost_usd: z.number().nonnegative().nullable(),
    /** Absent in artifacts of older runners. */
    cost_source: z.enum(['billed', 'estimate']).nullable().optional(),
    duration_ms: Count,
  })
  .strict();
export type CiAgentResult = z.infer<typeof CiAgentResult>;

/** The artifact uploaded by the CI workflow (`devdigest-result.json`). */
export const CiResultArtifact = z
  .object({
    schema_version: z.literal(1),
    runner: CiRunner,
    repository_id: Int.positive(),
    repository: z.string().max(200),
    pr_number: Int.positive(),
    head_sha: Sha40,
    base_sha: Sha40,
    github_run_id: z.string().regex(/^\d{1,20}$/),
    run_attempt: Int.positive(),
    agents: z.array(CiAgentResult).max(50),
  })
  .strict();
export type CiResultArtifact = z.infer<typeof CiResultArtifact>;

/** Stored in run_traces.trace; trace.ts itself does not change. */
export const CiRunTrace = RunTrace.extend({
  ci: z.object({
    manifest_schema_version: Int.nullable(),
    agent_version: Int.nullable(),
    content_hash: z.string().nullable(),
    content_hash_matches: z.boolean().nullable(),
    skills: z.array(CiSkillRef),
    runner: CiRunner,
    repository: z.string(),
    head_sha: z.string(),
    base_sha: z.string(),
    github_run_id: z.string(),
    run_attempt: Int,
    github_url: z.string(),
  }),
});
export type CiRunTrace = z.infer<typeof CiRunTrace>;

export const CiFile = z.object({ path: z.string(), contents: z.string(), editable: z.boolean() });
export type CiFile = z.infer<typeof CiFile>;

export const CiSettings = z.object({ triggers: z.array(CiTrigger).min(1).max(3), post_as: CiPostAs });
export type CiSettings = z.infer<typeof CiSettings>;

export const CiPreviewInput = z.object({ repo_id: z.string().uuid(), settings: CiSettings.nullable() });
export type CiPreviewInput = z.infer<typeof CiPreviewInput>;

export const CiPreview = z.object({
  repo: z.string(),
  slug: CiSlug,
  files: z.array(CiFile),
  runner: z.object({ path: z.string(), size_bytes: Count, sha256: z.string() }),
  settings: CiSettings,
  workflow_edited: z.boolean(),
  secret_status: z.enum(['set', 'not_set', 'unknown']),
  secrets_url: z.string(),
});
export type CiPreview = z.infer<typeof CiPreview>;

export const CiExportInput = CiSettings.extend({
  repo_id: z.string().uuid(),
  action: z.enum(['open_pr', 'zip']),
  workflow_yaml: z.string().min(1).max(64_000).nullable(),
});
export type CiExportInput = z.infer<typeof CiExportInput>;

export const CiRun = z.object({
  id: z.string(),
  repo: z.string(),
  pr_number: Int,
  agent_id: z.string().nullable(),
  agent: z.string(),
  agent_version: Int.nullable(),
  status: CiRunStatus,
  verdict: CiVerdict.nullable(),
  error: z.string().nullable(),
  critical: Count,
  warning: Count,
  suggestion: Count,
  cost_usd: z.number().nullable(),
  duration_ms: Count,
  head_sha: z.string(),
  github_url: z.string(),
  ran_at: z.string(),
});
export type CiRun = z.infer<typeof CiRun>;

export const CiInstallation = z.object({
  id: z.string(),
  agent_id: z.string(),
  repo_id: z.string().nullable(),
  repo: z.string(),
  slug: CiSlug,
  target_type: CiTarget,
  status: z.enum(['pr_open', 'manual', 'active']),
  agent_version: Int,
  workflow_version: Int,
  pr_url: z.string().nullable(),
  installed_at: z.string(),
  last_run: CiRun.nullable(),
});
export type CiInstallation = z.infer<typeof CiInstallation>;

export const CiExport = z.object({
  installation: CiInstallation,
  pr_url: z.string().nullable(),
  zip_name: z.string().nullable(),
  zip_base64: z.string().nullable(),
});
export type CiExport = z.infer<typeof CiExport>;

export const AgentCi = z.object({ installations: z.array(CiInstallation), runs: z.array(CiRun) });
export type AgentCi = z.infer<typeof AgentCi>;

export const CiRunList = z.object({ runs: z.array(CiRun) });
export type CiRunList = z.infer<typeof CiRunList>;

export const CiRefreshResult = z.object({
  added: Count,
  errors: z.array(z.object({ repo: z.string(), message: z.string() })),
});
export type CiRefreshResult = z.infer<typeof CiRefreshResult>;

// ===========================================================================
// Conformance (PRD ↔ PR) — API record (the analysis shape is `Conformance`)
// ===========================================================================

/** Request body for `POST /pulls/:id/conformance`. */
export const ConformanceInput = z.object({
  /** Spec path/id to compare against; if omitted, the first available spec. */
  spec: z.string().nullish(),
  provider: z.enum(['openai', 'anthropic', 'openrouter']).nullish(),
  model: z.string().nullish(),
});
export type ConformanceInput = z.infer<typeof ConformanceInput>;

/** A persisted conformance check (mirrors `conformance_checks` + the report). */
export const ConformanceReport = z.object({
  id: z.string(),
  pr_id: z.string(),
  report: Conformance,
});
export type ConformanceReport = z.infer<typeof ConformanceReport>;

// ===========================================================================
// Hooks (Secret-Leak + Phantom-API detectors) — emit grounding-exempt findings
// ===========================================================================

export const HookKind = z.enum(['secret_leak', 'phantom']);
export type HookKind = z.infer<typeof HookKind>;

/** Result of running the built-in detectors over a PR. */
export const HookScanResult = z.object({
  pr_id: z.string(),
  review_id: z.string().nullable(),
  findings: z.array(Finding),
});
export type HookScanResult = z.infer<typeof HookScanResult>;
