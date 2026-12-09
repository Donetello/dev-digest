/* Shared fixtures for the Skills Lab component tests. */
import type { SkillDetail, SkillListItem } from "@devdigest/shared";

export const SKILLS: SkillListItem[] = [
  {
    id: "s1",
    name: "pr-quality-rubric",
    description: "Rubric for evaluating overall PR quality across correctness, tests, and clarity.",
    type: "rubric",
    source: "manual",
    body: "# PR Quality Rubric\n\nEvaluate the pull request.",
    enabled: true,
    needs_vetting: false,
    version: 5,
    agent_count: 3,
    pull_rate: null,
    accept_rate: null,
  },
  {
    id: "s2",
    name: "secret-leakage-gate",
    description: "Detects sk_live, service_role, and NEXT_PUBLIC secrets.",
    type: "security",
    source: "community",
    body: "# Secrets",
    enabled: true,
    needs_vetting: false,
    version: 1,
    agent_count: 1,
    pull_rate: null,
    accept_rate: null,
  },
  {
    id: "s3",
    name: "phantom-api-gate",
    description: "Detects imports of functions that do not exist.",
    type: "security",
    source: "imported_url",
    body: "# Phantom",
    enabled: false,
    needs_vetting: true,
    version: 1,
    agent_count: 0,
    pull_rate: null,
    accept_rate: null,
  },
];

export function detailOf(s: SkillListItem, agents: SkillDetail["agents"] = []): SkillDetail {
  const { agent_count: _a, pull_rate: _p, accept_rate: _r, ...rest } = s;
  return { ...rest, agents };
}
