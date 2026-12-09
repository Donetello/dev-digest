/**
 * Conventions — ports the service depends on. `ConventionsRepo` is implemented
 * by `repository.ts`; the rest comes from the container.
 */
import type { LLMProvider } from '@devdigest/shared';
import type { ConventionRecord, NewConvention } from './domain.js';

export type { ConventionRecord, NewConvention };

export type LlmProviderId = 'openai' | 'anthropic' | 'openrouter';

/** All methods are scoped to the workspace. */
export interface ConventionsRepo {
  getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined>;
  /** The model picked for the feature in settings, if any. */
  getModelChoice(workspaceId: string): Promise<{ provider: LlmProviderId; model: string } | undefined>;
  /** Oldest first. */
  list(workspaceId: string, repoId: string): Promise<ConventionRecord[]>;
  /** In one transaction: drop the repo's undecided rows, then insert `rows`. */
  replacePending(workspaceId: string, repoId: string, rows: NewConvention[]): Promise<void>;
  get(workspaceId: string, id: string): Promise<ConventionRecord | undefined>;
  update(
    workspaceId: string,
    id: string,
    patch: { rule?: string; accepted?: boolean; rejected?: boolean },
  ): Promise<ConventionRecord | undefined>;
}

/** The slice of the app logger the service needs. */
export interface Log {
  error(obj: unknown, msg?: string): void;
}

export interface ConventionsDeps {
  conventions: ConventionsRepo;
  repoIntel: { getConventionSamples(repoId: string, n: number): Promise<string[]> };
  llm(id: LlmProviderId): Promise<LLMProvider>;
}
