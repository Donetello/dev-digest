/** Constants shared by the /skills routes (sidebar + skill page + ConfigTab + import modal). */
import type { SkillType } from "@devdigest/shared";

/** Tabs of a skill, in display order; the active one lives in `?tab=`. */
export const SKILL_TABS = ["config", "context", "preview", "evals", "stats", "versions"] as const;
export type SkillTab = (typeof SKILL_TABS)[number];
export const DEFAULT_SKILL_TAB: SkillTab = "config";

export const SKILL_TYPE_OPTIONS: readonly SkillType[] = ["rubric", "convention", "security", "custom"];

/** The skill form rules live in lib/ so other routes can use them; re-exported for /skills. */
export { SKILL_NAME_PATTERN, SKILL_LIMITS } from "@/lib/skill-rules";
