import type { GitHubClient, LLMProvider } from '@devdigest/shared';
import type { ClosingIssueReader, FeatureModelSettings, GitRefReader } from '../../platform/ports.js';
import type { NewStoredIntent, PullForIntent, StoredIntent } from './domain.js';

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
