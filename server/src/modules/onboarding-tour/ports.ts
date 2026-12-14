/**
 * onboarding-tour - ports the service depends on. `OnboardingTourRepo` is implemented by `repository.ts`;
 * the snapshot reader and the model settings are adapter ports from `platform/ports.ts`; `repoIntel` and
 * `llmOnce` come from the container, written structurally as in `blast/ports.ts`.
 */
import type { LLMProvider } from '@devdigest/shared';
import type { FeatureModelSettings, RepoSnapshotReader } from '../../platform/ports.js';
import type { TourRecord } from './domain/record.js';

/** The import graph as the `repoIntel` facade returns it (`IndexGraph` of `repo-intel/types.ts`, written structurally). */
export interface IndexGraph {
  /** PageRank per file. */
  ranks: { path: string; pagerank: number }[];
  /** Importer -> imported. */
  edges: { from: string; to: string }[];
  routes: { path: string; count: number }[];
  /** Files with a function or a class. */
  declaring: string[];
}

export interface OnboardingTourRepo {
  /** The repository in this workspace, or undefined. */
  getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined>;
  /** A clone job of the repository that is queued or running. */
  cloneJobActive(repoId: string): Promise<boolean>;
  /** The stored record; null when there is none or it has another shape. */
  read(repoId: string): Promise<TourRecord | null>;
  /** Replaces the record in one transaction that first locks the repository row; false: the repository is gone, nothing written. */
  save(repoId: string, record: TourRecord): Promise<boolean>;
}

export interface OnboardingTourDeps {
  onboardingTours: OnboardingTourRepo;
  repoSnapshots: RepoSnapshotReader;
  featureModels: FeatureModelSettings;
  repoIntel: { getIndexGraph(repoId: string): Promise<IndexGraph> };
  llmOnce(id: 'openai' | 'anthropic' | 'openrouter'): Promise<{ provider: LLMProvider; requests(): number }>;
}

/** The slice of the app logger the service needs. */
export interface Log {
  info(obj: unknown, msg?: string): void;
}
