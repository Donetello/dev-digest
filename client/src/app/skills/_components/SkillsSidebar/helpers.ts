import type { SkillListItem } from "@devdigest/shared";

/** Case-insensitive match on name, description and type. */
export function filterSkills<T extends Pick<SkillListItem, "name" | "description" | "type">>(skills: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return skills;
  return skills.filter((s) => `${s.name} ${s.description} ${s.type}`.toLowerCase().includes(q));
}
