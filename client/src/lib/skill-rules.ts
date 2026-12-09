/* skill-rules — the skill form rules, shared by /skills and any route that drafts a skill. */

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
