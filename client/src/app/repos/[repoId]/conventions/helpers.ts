import type { ConventionCandidate } from "@devdigest/shared";

export const DEFAULT_SKILL_NAME = "repo-conventions";

export function decisionOf(c: ConventionCandidate): "pending" | "accepted" | "rejected" {
  if (c.accepted) return "accepted";
  if (c.rejected) return "rejected";
  return "pending";
}

/** "path:33-36", "path:25" or "path". */
export function evidenceLabel(c: ConventionCandidate): string {
  const { evidence_path: path, evidence_start_line: start, evidence_end_line: end } = c;
  if (start == null) return path;
  return end == null || end === start ? `${path}:${start}` : `${path}:${start}-${end}`;
}

/** The skill the accepted conventions turn into (shown for review before it is saved). */
export function buildSkillDraft(
  repoFullName: string,
  accepted: ConventionCandidate[],
): { name: string; description: string; body: string } {
  const n = accepted.length;
  const blocks = accepted.map((c) =>
    [`## ${c.category?.trim() || "convention"}`, c.rule.trim(), `Detected in \`${evidenceLabel(c)}\`.`].join("\n"),
  );
  const body =
    [
      `# ${DEFAULT_SKILL_NAME}`,
      "House conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.",
      ...blocks,
    ].join("\n\n") + "\n";
  return {
    name: DEFAULT_SKILL_NAME,
    description: `${n} house ${n === 1 ? "convention" : "conventions"} extracted from ${repoFullName}`,
    body,
  };
}
