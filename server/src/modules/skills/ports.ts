/**
 * Skills — ports the service depends on. Implemented by `repository.ts`,
 * wired in `container.ts` (`container.skills`).
 */
import type { UrlFetcher } from '../../platform/ports.js';
import type {
  NewSkill,
  SkillChange,
  SkillRecord,
  SkillVersionRecord,
  SkillVersionSummary,
  SkillWithUsage,
} from './domain.js';

export type { NewSkill, SkillWithUsage };

/**
 * `list`, `get`, `insert`, `update` and `delete` are scoped to the workspace.
 * `agentsUsing`, `listVersions` and `getVersion` take only the skill id: call
 * them after the skill was found in the workspace (the service does).
 */
export interface SkillsRepo {
  /** Skills of the workspace, oldest first. */
  list(workspaceId: string): Promise<SkillWithUsage[]>;
  get(workspaceId: string, id: string): Promise<SkillRecord | undefined>;
  /** Agents linking the skill, by name. */
  agentsUsing(skillId: string): Promise<{ id: string; name: string }[]>;
  /** Insert the skill and its version 1. Throws SkillNameTakenError. */
  insert(workspaceId: string, input: NewSkill, note: string): Promise<SkillRecord>;
  /**
   * Read the row under a lock, let `decide` plan the change, write it (and a new
   * version row when `bumpVersion`) in one transaction. Undefined when not found.
   * Throws SkillNameTakenError.
   */
  update(
    workspaceId: string,
    id: string,
    decide: (current: SkillRecord) => SkillChange,
  ): Promise<SkillRecord | undefined>;
  delete(workspaceId: string, id: string): Promise<boolean>;
  /** Newest first, without bodies. */
  listVersions(skillId: string): Promise<SkillVersionSummary[]>;
  getVersion(skillId: string, version: number): Promise<SkillVersionRecord | undefined>;
}

export interface SkillsDeps {
  skills: SkillsRepo;
  /** Downloads the file behind an import-by-URL. */
  urlFetcher: UrlFetcher;
}
