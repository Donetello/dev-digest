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

const SLUG_STOP_WORDS = new Set([
  "always", "use", "the", "a", "an", "to", "of", "instead", "must", "should",
  "all", "in", "via", "through", "are", "is", "and", "with", "for",
]);

/** A short heading slug for a rule: up to four meaningful words ("convention" if none). */
export function slugifyRule(rule: string): string {
  const words = rule
    .toLowerCase()
    .replace(/`/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !SLUG_STOP_WORDS.has(w));
  return words.slice(0, 4).join("-") || "convention";
}

/** A code fence longer than any backtick run inside the snippet, so it cannot be closed early. */
export function snippetFence(snippet: string): string {
  const longest = Math.max(0, ...(snippet.match(/`+/g) ?? []).map((run) => run.length));
  return "`".repeat(Math.max(3, longest + 1));
}

function sentence(rule: string): string {
  const r = rule.trim();
  return /[.!?]$/.test(r) ? r : `${r}.`;
}

/** The skill the accepted conventions turn into (shown for review before it is saved). */
export function buildSkillDraft(
  repoFullName: string,
  accepted: ConventionCandidate[],
): { name: string; description: string; body: string } {
  const n = accepted.length;
  const used = new Map<string, number>();
  const blocks = accepted.map((c) => {
    const base = slugifyRule(c.rule);
    const seen = (used.get(base) ?? 0) + 1;
    used.set(base, seen);
    const heading = seen === 1 ? base : `${base}-${seen}`;
    const category = c.category?.trim();
    const fence = snippetFence(c.evidence_snippet);
    return [
      `## ${heading}`,
      sentence(c.rule),
      ...(category ? [`Category: ${category}`] : []),
      "",
      `Detected in \`${evidenceLabel(c)}\`:`,
      "",
      fence,
      c.evidence_snippet.replace(/\s+$/, ""),
      fence,
    ].join("\n");
  });
  const body =
    [
      `# ${DEFAULT_SKILL_NAME}`,
      `House conventions for \`${repoFullName}\`. Flag changes that violate any rule below and cite the offending \`file:line\`.`,
      ...blocks,
    ].join("\n\n") + "\n";
  return {
    name: DEFAULT_SKILL_NAME,
    description: `${n} house ${n === 1 ? "convention" : "conventions"} extracted from ${repoFullName}`,
    body,
  };
}
