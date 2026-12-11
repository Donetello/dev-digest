/**
 * Intent layer limits. They bound how much of each source reaches the model
 * (cost, injection surface) and how long the step may take. Shared by the
 * pure input clamp here and by the server use case that gathers the sources.
 */
export const INTENT_LIMITS = {
  /** PR description, characters kept. */
  descriptionChars: 4000,
  /** Linked issue body, characters kept. */
  issueChars: 4000,
  /** One plan/spec document, characters kept. */
  docChars: 8000,
  /** Documents read per PR. */
  maxDocs: 3,
  /** PR title and issue title, characters kept. */
  titleChars: 300,
  /** Branch name, characters kept. */
  branchChars: 200,
  /** Commit messages sent to the model. */
  maxCommits: 30,
  /** One commit message, characters kept. */
  commitChars: 500,
  /** Changed-file paths sent to the model. */
  maxPaths: 100,
  /** One changed-file path, characters kept. */
  pathChars: 300,
  /** External links recorded (never fetched). */
  maxExternal: 5,
  /** Prose length (after stripping template noise) that makes a description "substantive". */
  substantiveChars: 80,
  /** One model call: timeout. */
  requestTimeoutMs: 60_000,
  /** One model call: structured-output retries. */
  requestMaxRetries: 1,
} as const;
