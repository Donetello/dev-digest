import type { AgentSkillLink, SetAgentSkillsInput, SkillListItem } from "@devdigest/shared";
import { estimateTokens } from "@/lib/estimate-tokens";

/** One linked skill as the tab shows it; `enabled` is the agent's switch, not the skill's. */
export type LinkedRow = { skill: SkillListItem; enabled: boolean };

/** Return a copy of `list` with the item at `from` moved to `to` (clamped). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  if (from < 0 || from >= next.length) return next;
  const target = Math.max(0, Math.min(next.length - 1, to));
  const [item] = next.splice(from, 1);
  next.splice(target, 0, item as T);
  return next;
}

/** Links in prompt order, joined with their skills; a link whose skill is gone is dropped. */
export function joinLinks(links: readonly AgentSkillLink[], skills: readonly SkillListItem[]): LinkedRow[] {
  const byId = new Map(skills.map((s) => [s.id, s]));
  return [...links]
    .sort((a, b) => a.order - b.order)
    .flatMap((l) => {
      const skill = byId.get(l.skill_id);
      return skill ? [{ skill, enabled: l.enabled }] : [];
    });
}

/** Reaches the prompt: on for this agent and enabled on the Skills page. */
export function isActive(row: LinkedRow): boolean {
  return row.enabled && row.skill.enabled;
}

/** Approximate tokens the active skills add to the prompt. */
export function activeTokens(rows: readonly LinkedRow[]): number {
  return rows.filter(isActive).reduce((sum, r) => sum + estimateTokens(r.skill.body), 0);
}

/** The request body for saving `rows` in their current order. */
export function toLinksInput(rows: readonly LinkedRow[]): SetAgentSkillsInput["links"] {
  return rows.map((r) => ({ skill_id: r.skill.id, enabled: r.enabled }));
}

/** One row of the tab's single list: every skill, linked or not. */
export type SkillRow = { skill: SkillListItem; linked: boolean; enabled: boolean };

/** Linked skills first in prompt order, then the unlinked ones in list order. */
export function allRows(linked: readonly LinkedRow[], skills: readonly SkillListItem[]): SkillRow[] {
  const ids = new Set(linked.map((r) => r.skill.id));
  return [
    ...linked.map((r) => ({ skill: r.skill, linked: true, enabled: r.enabled })),
    ...skills.filter((s) => !ids.has(s.id)).map((skill) => ({ skill, linked: false, enabled: false })),
  ];
}

/** The checkbox: on when the skill is linked to this agent and switched on for it. */
export function isChecked(row: SkillRow): boolean {
  return row.linked && row.enabled;
}

/** The links after (un)checking `skill`: checking links it at the end (or switches an
    existing link on), unchecking unlinks it. */
export function setChecked(linked: readonly LinkedRow[], skill: SkillListItem, checked: boolean): LinkedRow[] {
  if (!checked) return linked.filter((r) => r.skill.id !== skill.id);
  if (linked.some((r) => r.skill.id === skill.id)) {
    return linked.map((r) => (r.skill.id === skill.id ? { ...r, enabled: true } : r));
  }
  return [...linked, { skill, enabled: true }];
}

/** Rows whose name, description or type contains the query (case-insensitive). */
export function filterRows<T extends { skill: SkillListItem }>(rows: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter((r) => `${r.skill.name} ${r.skill.description} ${r.skill.type}`.toLowerCase().includes(q));
}
