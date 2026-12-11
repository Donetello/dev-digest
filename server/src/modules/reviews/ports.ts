import type { GitHubClient, LLMProvider } from '@devdigest/shared';
import type { ClosingIssueReader, FeatureModelSettings, GitRefReader } from '../../platform/ports.js';
import type {
  NewStoredIntent,
  PullForIntent,
  ReviewFindingRefs,
  RunRecord,
  RunReviewRecord,
  SmartDiffSourceFile,
  StoredIntent,
} from './domain.js';

/** Persistence the intent use case needs. Speaks domain types only. */
export interface IntentRepo {
  /** The pull request with its repository, or undefined when it is not in the workspace. */
  getPull(workspaceId: string, prId: string): Promise<PullForIntent | undefined>;
  /** Up to `limit` commit messages of the PR, in commit order. */
  listCommitMessages(prId: string, limit: number): Promise<string[]>;
  /** The PR's changed files with their patches (a patch may be null). */
  listFiles(prId: string): Promise<{ path: string; additions: number; deletions: number; patch: string | null }[]>;
  get(prId: string): Promise<StoredIntent | undefined>;
  upsert(prId: string, value: NewStoredIntent): Promise<StoredIntent>;
}

/** Persistence the Smart Diff use case needs. Speaks domain types only. */
export interface SmartDiffRepo {
  /** True when the PR exists in this workspace. */
  hasPull(workspaceId: string, prId: string): Promise<boolean>;
  /** The PR's changed files, ordered by path. */
  listFiles(prId: string): Promise<SmartDiffSourceFile[]>;
  /** Every review of the PR, newest first, with its findings' anchors. */
  listReviewFindings(prId: string): Promise<ReviewFindingRefs[]>;
}

/** Everything the Smart Diff use case needs. The container satisfies it structurally. */
export interface SmartDiffDeps {
  smartDiff: SmartDiffRepo;
}

/** Persistence the run-result use case needs. Speaks domain types only. */
export interface RunResultRepo {
  /** The run with its agent name, PR number and repo full name; undefined when not in this workspace. */
  getRun(workspaceId: string, runId: string): Promise<RunRecord | undefined>;
  /** Reviews with reviews.run_id = runId in this workspace, each with its findings ordered by file, start line. */
  listReviews(workspaceId: string, runId: string): Promise<RunReviewRecord[]>;
}

/** Everything the run-result use case needs. The container satisfies it structurally. */
export interface RunResultDeps {
  runResults: RunResultRepo;
}

/** Where the use case reports progress; the run logger satisfies it as is. */
export interface IntentEvents {
  info(msg: string, data?: unknown): void;
  tool(msg: string, data?: unknown): void;
  result(msg: string, data?: unknown): void;
}

/** Minimal pino-compatible logger. */
export interface Log {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
}

/**
 * Everything the intent use case needs. The container satisfies it
 * structurally; there is deliberately no URL fetcher in here: links to other
 * places are recorded, never loaded.
 */
export interface IntentDeps {
  intents: IntentRepo;
  featureModels: FeatureModelSettings;
  gitRefReader: GitRefReader;
  closingIssues(): Promise<ClosingIssueReader>;
  github(): Promise<Pick<GitHubClient, 'getIssue'>>;
  llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider>;
}
