/**
 * project-context - ports the service depends on. `ProjectContextRepo` is implemented by
 * `repository.ts`; the committed-file reader is an adapter port from `platform/ports.ts`.
 */
import type { CommittedFileReader } from '../../platform/ports.js';
import type { SkipReason } from './domain.js';

export type SetOwner = { kind: 'agent' | 'skill'; id: string };

export interface ProjectContextRepo {
  /** The repository in this workspace, or undefined. */
  getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined>;
  /** Whether the agent or skill belongs to this workspace. */
  ownerExists(workspaceId: string, owner: SetOwner): Promise<boolean>;
  /** The agent's skills that are switched on, in link order: the link and the skill both on. */
  activeSkills(agentId: string): Promise<{ id: string; name: string }[]>;
  /** Stored paths of each owner for the repository, in order (an owner without any is absent). */
  pathsOf(kind: SetOwner['kind'], ids: string[], repoId: string): Promise<Map<string, string[]>>;
  /**
   * Replaces the whole set in one transaction that first locks the owner row. `check` gets the
   * stored set and may throw: nothing is then written.
   */
  replacePaths(owner: SetOwner, repoId: string, next: string[], check: (current: string[]) => void): Promise<void>;
  /** Every (agent, path) of the repository: the agent's own paths and those of its active skills. Switched-off agents count. */
  usage(workspaceId: string, repoId: string): Promise<{ agentId: string; path: string }[]>;
}

export interface ProjectContextDeps {
  projectContextRepo: ProjectContextRepo;
  committedFiles: CommittedFileReader;
}

/** The slice of the app logger the service needs. Paths, reasons and counts only - never document text. */
export interface Log {
  info(obj: unknown, msg?: string): void;
}

/** The documents of one review run, as `run-executor` sends them to the engine. */
export interface RunDocuments {
  documents: { path: string; text: string; tokens: number }[];
  skipped: { path: string; reason: SkipReason }[];
  /** The Live log line. */
  summary: string;
}

export interface RunDocumentResolver {
  forRun(input: { workspaceId: string; repoId: string; agentId: string; skillIds: string[] }): Promise<RunDocuments>;
}
