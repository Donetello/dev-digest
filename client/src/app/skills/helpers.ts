import type { ImportErrorReason } from "@devdigest/shared";
import { DEFAULT_SKILL_TAB, SKILL_LIMITS, SKILL_NAME_PATTERN, SKILL_TABS, type SkillTab } from "./constants";

/** Same rules as the server: a form that breaks them cannot be saved. */
export function isValidSkillForm(v: { name: string; description: string; body: string }): boolean {
  return (
    SKILL_NAME_PATTERN.test(v.name) &&
    v.name.length <= SKILL_LIMITS.nameMax &&
    v.description.trim().length > 0 &&
    v.description.length <= SKILL_LIMITS.descriptionMax &&
    v.body.trim().length > 0 &&
    v.body.length <= SKILL_LIMITS.bodyMax
  );
}

/** The ?tab= value, or Config when missing or unknown. */
export function resolveTab(raw: string | null): SkillTab {
  return (SKILL_TABS as readonly string[]).includes(raw ?? "") ? (raw as SkillTab) : DEFAULT_SKILL_TAB;
}

/** `name` if free, else the first free `name-2`, `name-3`, ... (base cut to fit the name limit). */
export function freeSkillName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const base = name.slice(0, SKILL_LIMITS.nameMax - suffix.length).replace(/-+$/, "");
    const candidate = `${base}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Client-side pre-check of a picked file; the server re-validates. */
export function checkImportFile(file: { name: string; size: number }): ImportErrorReason | null {
  if (!/\.(md|zip)$/i.test(file.name)) return "unsupported_type";
  if (file.size === 0) return "empty";
  if (file.size > SKILL_LIMITS.importBytes) return "too_large";
  return null;
}
