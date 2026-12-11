/**
 * blast — ports the service depends on. `BlastRepo` is implemented by
 * `repository.ts`; `repoIntel` comes from the container (structurally).
 */
import type { BlastSource } from './domain.js';

export interface BlastPull {
  id: string;
  repoId: string;
}

/** All methods that start from a request are scoped to the workspace. */
export interface BlastRepo {
  /** The PR in this workspace, or undefined. */
  getPull(workspaceId: string, prId: string): Promise<BlastPull | undefined>;
  /** Paths of the PR's stored changed files (pr_files), ordered by path. */
  listChangedFiles(prId: string): Promise<string[]>;
}

export interface BlastDeps {
  blast: BlastRepo;
  repoIntel: {
    getBlastRadius(repoId: string, changedFiles: string[]): Promise<BlastSource>;
    getIndexState(repoId: string): Promise<{ lastIndexedSha: string }>;
  };
}

/** The slice of the app logger the service needs. */
export interface Log {
  info(obj: unknown, msg?: string): void;
}
