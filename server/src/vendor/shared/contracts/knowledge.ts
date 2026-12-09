import { z } from 'zod';

/**
 * Conformance, Onboarding, Eval, Memory, Conventions, Skills,
 * Agents and their DTOs.
 */

// ---- Conformance ----
export const ConformanceStatus = z.enum(['implemented', 'missing', 'out_of_scope']);
export type ConformanceStatus = z.infer<typeof ConformanceStatus>;

export const ConformanceItem = z.object({
  requirement: z.string(),
  status: ConformanceStatus,
  evidence_file: z.string().nullish(),
  notes: z.string().nullish(),
});
export type ConformanceItem = z.infer<typeof ConformanceItem>;

export const Conformance = z.object({
  spec_id: z.string(),
  spec_title: z.string(),
  items: z.array(ConformanceItem),
  completeness_pct: z.number().min(0).max(100),
});
export type Conformance = z.infer<typeof Conformance>;

// ---- Onboarding ----
export const OnboardingLink = z.object({
  label: z.string(),
  path: z.string(),
});
export type OnboardingLink = z.infer<typeof OnboardingLink>;

export const OnboardingSection = z.object({
  kind: z.string(),
  title: z.string(),
  body: z.string(), // markdown
  diagram: z.string().nullish(), // mermaid
  links: z.array(OnboardingLink),
});
export type OnboardingSection = z.infer<typeof OnboardingSection>;

export const Onboarding = z.object({
  sections: z.array(OnboardingSection),
});
export type Onboarding = z.infer<typeof Onboarding>;

// ---- Eval ----
export const EvalPerTrace = z.object({
  name: z.string(),
  pass: z.boolean(),
  expected: z.unknown(),
  actual: z.unknown(),
});
export type EvalPerTrace = z.infer<typeof EvalPerTrace>;

export const EvalRun = z.object({
  recall: z.number().min(0).max(1),
  precision: z.number().min(0).max(1),
  citation_accuracy: z.number().min(0).max(1),
  traces_passed: z.number().int(),
  traces_total: z.number().int(),
  duration_ms: z.number().int(),
  cost_usd: z.number().nullable(),
  per_trace: z.array(EvalPerTrace),
});
export type EvalRun = z.infer<typeof EvalRun>;

export const EvalOwnerKind = z.enum(['skill', 'agent']);
export type EvalOwnerKind = z.infer<typeof EvalOwnerKind>;

export const EvalCase = z.object({
  id: z.string(),
  owner_kind: EvalOwnerKind,
  owner_id: z.string(),
  name: z.string(),
  input_diff: z.string(),
  input_files: z.unknown(),
  input_meta: z.unknown(),
  expected_output: z.unknown(),
  notes: z.string().nullish(),
});
export type EvalCase = z.infer<typeof EvalCase>;

// ---- Memory ----
export const MemoryScope = z.enum(['repo', 'global', 'team']);
export type MemoryScope = z.infer<typeof MemoryScope>;

export const MemoryKind = z.enum([
  'decision',
  'convention',
  'preference',
  'fact',
  'learning',
]);
export type MemoryKind = z.infer<typeof MemoryKind>;

export const MemorySource = z.object({
  pr: z.number().int().nullish(),
  context: z.string(),
});
export type MemorySource = z.infer<typeof MemorySource>;

export const MemoryItem = z.object({
  content: z.string(),
  scope: MemoryScope,
  kind: MemoryKind,
  confidence: z.number().min(0).max(1),
  sources: z.array(MemorySource),
});
export type MemoryItem = z.infer<typeof MemoryItem>;

// ---- Skills ----
export const SkillType = z.enum(['rubric', 'convention', 'security', 'custom']);
export type SkillType = z.infer<typeof SkillType>;

export const SkillSource = z.enum(['manual', 'imported_url', 'imported_file', 'extracted', 'community']);
export type SkillSource = z.infer<typeof SkillSource>;

export const Skill = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  type: SkillType,
  source: SkillSource,
  body: z.string(),
  enabled: z.boolean(),
  // Imported skills stay true until the first time they are enabled.
  needs_vetting: z.boolean(),
  version: z.number().int(),
  evidence_files: z.array(z.string()).nullish(),
});
export type Skill = z.infer<typeof Skill>;

// A skill as the Skills list shows it: usage counted from agent_skills.
// pull_rate / accept_rate stay null until findings are attributed to skills.
export const SkillListItem = Skill.extend({
  agent_count: z.number().int(),
  pull_rate: z.number().nullable(),
  accept_rate: z.number().nullable(),
});
export type SkillListItem = z.infer<typeof SkillListItem>;

export const SkillDetail = Skill.extend({
  agents: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type SkillDetail = z.infer<typeof SkillDetail>;

// One snapshot of a skill body. A new one is written only when the body changes.
export const SkillVersion = z.object({
  version: z.number().int(),
  note: z.string().nullable(),
  created_at: z.string(),
  is_current: z.boolean(),
});
export type SkillVersion = z.infer<typeof SkillVersion>;

export const SkillVersionDetail = SkillVersion.extend({ body: z.string() });
export type SkillVersionDetail = z.infer<typeof SkillVersionDetail>;

export const CreateSkillInput = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  enabled: z.boolean().optional(),
  note: z.string().optional(),
});
export type CreateSkillInput = z.infer<typeof CreateSkillInput>;

// Only these sources may be sent on create; everything else is set by the server.
export const ImportedSkillSource = z.enum(['imported_file', 'imported_url', 'community', 'extracted']);
export type ImportedSkillSource = z.infer<typeof ImportedSkillSource>;

export const CreateSkillRequest = CreateSkillInput.extend({ source: ImportedSkillSource.optional() });
export type CreateSkillRequest = z.infer<typeof CreateSkillRequest>;

export const UpdateSkillInput = CreateSkillInput.partial();
export type UpdateSkillInput = z.infer<typeof UpdateSkillInput>;

// Import preview: warnings and errors are codes; the client translates them.
export const SkillImportWarning = z.enum([
  'frontmatter_broken',
  'name_from_heading',
  'name_adjusted',
  'name_missing',
  'description_missing',
  'description_too_long',
  'type_unknown',
  'body_too_long',
  'hidden_characters',
]);
export type SkillImportWarning = z.infer<typeof SkillImportWarning>;

export const ImportErrorReason = z.enum([
  'empty',
  'too_large',
  'unsupported_type',
  'not_utf8',
  'not_a_zip',
  'unsupported_zip',
  'encrypted',
  'entry_too_large',
  'no_markdown',
  'ambiguous_markdown',
  // import by URL only
  'invalid_url',
  'fetch_failed',
  'html_page',
]);
export type ImportErrorReason = z.infer<typeof ImportErrorReason>;

export const ImportSkillFileInput = z.object({
  file_name: z.string().max(255),
  content_base64: z.string(),
});
export type ImportSkillFileInput = z.infer<typeof ImportSkillFileInput>;

export const ImportSkillUrlInput = z.object({
  url: z.string().min(1).max(2048),
});
export type ImportSkillUrlInput = z.infer<typeof ImportSkillUrlInput>;

export const SkillImportPreview = z.object({
  name: z.string(),
  description: z.string(),
  type: SkillType,
  body: z.string(),
  warnings: z.array(SkillImportWarning),
  ignored_files: z.array(z.string()),
});
export type SkillImportPreview = z.infer<typeof SkillImportPreview>;

export const CommunitySkill = z.object({
  name: z.string(),
  repo: z.string(),
  stars: z.number().int(),
  lang: z.string(),
  desc: z.string(),
  tags: z.array(z.string()),
  type: SkillType,
  body: z.string(),
});
export type CommunitySkill = z.infer<typeof CommunitySkill>;

// ---- Conventions ----
export const ConventionCandidate = z.object({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  confidence: z.number().min(0).max(1),
  accepted: z.boolean(),
  rejected: z.boolean(),
  category: z.string().nullable(),
  evidence_start_line: z.number().int().nullable(),
  evidence_end_line: z.number().int().nullable(),
});
export type ConventionCandidate = z.infer<typeof ConventionCandidate>;

export const ConventionDecision = z.enum(['pending', 'accepted', 'rejected']);
export type ConventionDecision = z.infer<typeof ConventionDecision>;

export const UpdateConventionInput = z.object({ rule: z.string().optional(), decision: ConventionDecision.optional() });
export type UpdateConventionInput = z.infer<typeof UpdateConventionInput>;

export const ConventionList = z.object({
  candidates: z.array(ConventionCandidate),
  last_scan_at: z.string().nullable(),
  scan: z.object({ proposed: z.number().int(), kept: z.number().int(), files: z.number().int() }).nullish(),
});
export type ConventionList = z.infer<typeof ConventionList>;

// ---- Agents ----
// 'openrouter' routes through the OpenAI-compatible API (OpenAIProvider with a
// custom baseURL) — used by the CI runner for cheap models (DeepSeek/GLM/MiniMax).
export const Provider = z.enum(['openai', 'anthropic', 'openrouter']);
export type Provider = z.infer<typeof Provider>;

// Review execution strategy (matches @devdigest/reviewer-core's ReviewStrategy):
//  - single-pass: send the WHOLE diff in ONE model call (default)
//  - map-reduce:  one model call PER changed file (for very large diffs)
//  - auto:        single-pass, switching to map-reduce when the diff is large
export const ReviewStrategy = z.enum(['single-pass', 'map-reduce', 'auto']);
export type ReviewStrategy = z.infer<typeof ReviewStrategy>;

// CI gate policy — when a review should BLOCK (REQUEST_CHANGES + fail the check)
// vs just comment. Deterministic from finding severities, NOT the model's verdict:
//  - never:    never block, always comment (advisory only)
//  - critical: block iff >=1 CRITICAL finding (default)
//  - warning:  block iff >=1 WARNING or CRITICAL finding
//  - any:      block iff >=1 finding of any severity
export const CiFailOn = z.enum(['never', 'critical', 'warning', 'any']);
export type CiFailOn = z.infer<typeof CiFailOn>;

export const Agent = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  enabled: z.boolean(),
  version: z.number().int(),
  strategy: ReviewStrategy.default('single-pass'),
  ci_fail_on: CiFailOn.default('critical'),
  // Inject repo-intel context (repo skeleton + callers + rank note) into this
  // agent's review prompt. Default on; gated again by the global flag.
  repo_intel: z.boolean().default(true),
});
export type Agent = z.infer<typeof Agent>;

// An agent in the agents list, with how many skills are linked to it (on or off).
export const AgentListItem = Agent.extend({ skill_count: z.number().int() });
export type AgentListItem = z.infer<typeof AgentListItem>;

export const AgentSkillLink = z.object({
  agent_id: z.string(),
  skill_id: z.string(),
  order: z.number().int(),
  // Off = linked but left out of this agent's prompt.
  enabled: z.boolean(),
});
export type AgentSkillLink = z.infer<typeof AgentSkillLink>;

// Replaces an agent's links; list position becomes the order.
export const SetAgentSkillsInput = z.object({
  links: z.array(z.object({ skill_id: z.string(), enabled: z.boolean() })),
});
export type SetAgentSkillsInput = z.infer<typeof SetAgentSkillsInput>;

// The immutable config snapshot captured in `agent_versions` whenever an agent's
// config changes (everything but `enabled`). Mirrors the shape written by the
// agents repository — provider/model/prompt/output_schema/strategy/gate/repo_intel
// plus the ordered skill ids linked at snapshot time. Used for reproducibility
// (eval replays a past version) and for surfacing an agent's edit history.
export const AgentVersionConfig = z.object({
  provider: Provider,
  model: z.string(),
  system_prompt: z.string(),
  output_schema: z.unknown().nullish(),
  strategy: ReviewStrategy,
  ci_fail_on: CiFailOn,
  repo_intel: z.boolean(),
  skills: z.array(z.string()),
});
export type AgentVersionConfig = z.infer<typeof AgentVersionConfig>;

export const AgentVersion = z.object({
  agent_id: z.string(),
  version: z.number().int(),
  config: AgentVersionConfig,
  created_at: z.string(),
});
export type AgentVersion = z.infer<typeof AgentVersion>;
