/** Constants shared by the /skills routes (sidebar + skill page + ConfigTab + import modal). */
import type { SkillType } from "@devdigest/shared";

/** Tabs of a skill, in display order; the active one lives in `?tab=`. */
export const SKILL_TABS = ["config", "preview", "evals", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];
export const DEFAULT_SKILL_TAB: SkillTab = "config";

export const SKILL_TYPE_OPTIONS: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** Must match the server's rules (server/src/modules/skills/domain.ts). */
export const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const SKILL_LIMITS = {
  nameMax: 64,
  descriptionMax: 300,
  bodyMax: 20_000,
  noteMax: 120,
  /** Max size of an imported .md/.zip, in bytes. */
  importBytes: 1_048_576,
} as const;
