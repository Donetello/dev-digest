import { describe, it, expect } from "vitest";
import type { AgentSkillLink, SkillListItem } from "@devdigest/shared";
import {
  activeTokens,
  allRows,
  filterRows,
  isActive,
  isChecked,
  joinLinks,
  moveItem,
  setChecked,
  toLinksInput,
} from "./helpers";

const skill = (id: string, name: string, over: Partial<SkillListItem> = {}): SkillListItem => ({
  id,
  name,
  description: `${name} description`,
  type: "custom",
  source: "manual",
  body: `# ${name}`,
  enabled: true,
  needs_vetting: false,
  version: 1,
  agent_count: 0,
  pull_rate: null,
  accept_rate: null,
  ...over,
});
const link = (skill_id: string, order: number, enabled = true): AgentSkillLink => ({
  agent_id: "a1",
  skill_id,
  order,
  enabled,
});

describe("moveItem", () => {
  it("moves an item and clamps the target to the list", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, -5)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 7, 0)).toEqual(["a", "b"]);
  });
});

describe("joinLinks", () => {
  it("orders by link order and drops links to a skill that no longer exists", () => {
    const skills = [skill("s1", "one"), skill("s2", "two")];
    const rows = joinLinks([link("s2", 3, false), link("gone", 0), link("s1", 1)], skills);
    expect(rows.map((r) => [r.skill.id, r.enabled])).toEqual([
      ["s1", true],
      ["s2", false],
    ]);
  });
});

describe("isActive / activeTokens", () => {
  it("counts only rows that are on for the agent and enabled on the Skills page", () => {
    const on = { skill: skill("s1", "one", { body: "x".repeat(40) }), enabled: true };
    const offHere = { skill: skill("s2", "two", { body: "y".repeat(400) }), enabled: false };
    const offGlobally = { skill: skill("s3", "three", { body: "z".repeat(400), enabled: false }), enabled: true };
    expect([on, offHere, offGlobally].map(isActive)).toEqual([true, false, false]);
    expect(activeTokens([on, offHere, offGlobally])).toBe(10);
  });
});

describe("toLinksInput", () => {
  it("keeps the row order and each row's switch", () => {
    const rows = [
      { skill: skill("s2", "two"), enabled: false },
      { skill: skill("s1", "one"), enabled: true },
    ];
    expect(toLinksInput(rows)).toEqual([
      { skill_id: "s2", enabled: false },
      { skill_id: "s1", enabled: true },
    ]);
  });
});

describe("allRows / isChecked", () => {
  it("puts linked skills first in link order, then the rest; checked = linked and on", () => {
    const skills = [skill("s1", "one"), skill("s2", "two"), skill("s3", "three")];
    const rows = allRows(
      [
        { skill: skills[2]!, enabled: false },
        { skill: skills[0]!, enabled: true },
      ],
      skills,
    );
    expect(rows.map((r) => [r.skill.id, r.linked, isChecked(r)])).toEqual([
      ["s3", true, false],
      ["s1", true, true],
      ["s2", false, false],
    ]);
  });
});

describe("setChecked", () => {
  const skills = [skill("s1", "one"), skill("s2", "two")];
  it("links an unlinked skill at the end, switched on", () => {
    expect(toLinksInput(setChecked([{ skill: skills[0]!, enabled: true }], skills[1]!, true))).toEqual([
      { skill_id: "s1", enabled: true },
      { skill_id: "s2", enabled: true },
    ]);
  });
  it("switches on a linked-but-off skill in place", () => {
    const linked = [
      { skill: skills[1]!, enabled: false },
      { skill: skills[0]!, enabled: true },
    ];
    expect(toLinksInput(setChecked(linked, skills[1]!, true))).toEqual([
      { skill_id: "s2", enabled: true },
      { skill_id: "s1", enabled: true },
    ]);
  });
  it("unchecking unlinks", () => {
    expect(setChecked([{ skill: skills[0]!, enabled: true }], skills[0]!, false)).toEqual([]);
  });
});

describe("filterRows", () => {
  it("filters by name, description or type ignoring case", () => {
    const rows = [
      { skill: skill("s1", "edge-cases") },
      { skill: skill("s2", "secret-leakage-gate", { type: "security" }) },
    ];
    expect(filterRows(rows, " EDGE ").map((r) => r.skill.id)).toEqual(["s1"]);
    expect(filterRows(rows, "security").map((r) => r.skill.id)).toEqual(["s2"]);
    expect(filterRows(rows, "")).toHaveLength(2);
  });
});
