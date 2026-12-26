/**
 * @devdigest/reviewer-core — the review engine.
 *
 * Pure review logic shared by the server (local reviews in the studio) and the
 * agent-runner (CI). NO database, GitHub, or filesystem access; the only side
 * effect is an LLM call through an INJECTED LLMProvider (so it is mock-testable).
 *
 * Consumers wire it via a tsconfig path alias (`@devdigest/reviewer-core` →
 * `../reviewer-core/src`) and consume the TypeScript source directly (tsx in
 * dev, vitest in tests, @vercel/ncc bundle in the runner). The package itself
 * never emits JS — its `build` is a type-check.
 */

// Prompt assembly + prompt-injection hardening.
export {
  assemblePrompt,
  wrapUntrusted,
  renderIntentSection,
  describePromptSections,
  type PromptSectionStat,
  type PromptSectionName,
  type PromptSectionSource,
  type TokenCounter,
  type PromptIntent,
  type ProjectDocument,
  type PromptParts,
  type AssembledPrompt,
} from './prompt.js';

// Intent layer — reference parsing, the confidence rule, and the model step.
export { INTENT_LIMITS } from './intent/limits.js';
export {
  extractClosingIssueRefs,
  extractDocLinks,
  normalizeRepoPath,
  type RepoRef2,
  type DocLink,
} from './intent/links.js';
export {
  isSubstantiveDescription,
  confidenceFromSources,
  lowerConfidence,
} from './intent/confidence.js';
export {
  INTENT_SCHEMA_NAME,
  INTENT_PROMPT_VERSION,
  IntentDraft,
  clampIntentInput,
  canonicalIntentInput,
  buildIntentMessages,
  deriveIntent,
  type IntentInput,
  type DerivedIntent,
} from './intent/derive.js';

// Citation grounding — the mandatory mechanical gate for diff findings.
export {
  groundFindings,
  groundingSummary,
  type GroundingOptions,
  type GroundingResult,
} from './grounding.js';

// Structured-output helpers (Zod → JSON Schema + parse-with-repair).
export {
  toJsonSchema,
  extractJson,
  parseWithRepair,
  markUnusableAnswer,
  unusableAnswerUsage,
  type AnswerUsage,
  type JsonSchema,
  type ParseResult,
} from './llm/structured.js';

// Map-reduce helpers (reduce partials, slice a file's diff).
export { reduceReviews, sliceDiff } from './review/reduce.js';

// The engine entry point: given (diff + resolved agent inputs + LLM) → grounded Review.
export {
  reviewPullRequest,
  DEFAULT_MAP_THRESHOLD_LINES,
  DEFAULT_REVIEW_MAX_RETRIES,
  type ReviewInput,
  type ReviewOutcome,
  type ReviewEvent,
  type ReviewStrategy,
  type ReviewMode,
  type PromptLogRecord,
} from './review/run.js';

// Unified-diff parser — shared by the server and the CI runner.
export { parseUnifiedDiff } from './diff.js';

// Output: grounded Review → GitHubReviewPayload (body + inline comments + event).
export {
  toReviewPayload,
  gateTriggered,
  countBlockers,
  type ToReviewOptions,
} from './output/to-review.js';

// The single OpenAI-compatible structured provider (OpenRouter), shared by the
// CI runner and the server's openrouter path. Owns session grouping + guards.
export { OpenRouterProvider, type OpenRouterProviderOptions } from './llm/openrouter.js';
