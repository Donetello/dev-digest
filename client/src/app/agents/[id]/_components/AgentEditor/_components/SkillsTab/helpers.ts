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

/** Skills not linked yet, filtered by name, description or type (case-insensitive). */
export function availableSkills(
  skills: readonly SkillListItem[],
  rows: readonly LinkedRow[],
  query: string,
): SkillListItem[] {
  const linked = new Set(rows.map((r) => r.skill.id));
  const q = query.trim().toLowerCase();
  return skills.filter(
    (s) => !linked.has(s.id) && (!q || `${s.name} ${s.description} ${s.type}`.toLowerCase().includes(q)),
  );
}
