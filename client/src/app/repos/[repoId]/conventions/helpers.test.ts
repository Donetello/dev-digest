import { describe, it, expect } from "vitest";
import type { ConventionCandidate } from "@devdigest/shared";
import { DEFAULT_SKILL_NAME, buildSkillDraft, decisionOf, evidenceLabel } from "./helpers";

function cand(over: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Use named exports",
    evidence_path: "src/a.ts",
    evidence_snippet: "x",
    confidence: 0.9,
    accepted: false,
    rejected: false,
    category: "exports",
    evidence_start_line: 33,
    evidence_end_line: 36,
    ...over,
  };
}

describe("evidenceLabel", () => {
  it("formats a range, a single line and no lines", () => {
    expect(evidenceLabel(cand())).toBe("src/a.ts:33-36");
    expect(evidenceLabel(cand({ evidence_start_line: 25, evidence_end_line: 25 }))).toBe("src/a.ts:25");
    expect(evidenceLabel(cand({ evidence_start_line: null, evidence_end_line: null }))).toBe("src/a.ts");
  });
});

describe("decisionOf", () => {
  it("maps flags to a decision", () => {
    expect(decisionOf(cand({ accepted: true }))).toBe("accepted");
    expect(decisionOf(cand({ rejected: true }))).toBe("rejected");
    expect(decisionOf(cand())).toBe("pending");
  });
});

describe("buildSkillDraft", () => {
  it("builds the draft for two accepted candidates", () => {
    const d = buildSkillDraft("acme/payments-api", [
      cand({ rule: "  Use named exports  " }),
      cand({ id: "c2", rule: "Wrap errors", category: null, evidence_path: "src/b.ts", evidence_start_line: 25, evidence_end_line: 25 }),
    ]);
    expect(d.name).toBe(DEFAULT_SKILL_NAME);
    expect(d.description).toBe("2 house conventions extracted from acme/payments-api");
    expect(d.body).toBe(
      [
        "# repo-conventions",
        "",
        "House conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.",
        "",
        "## exports",
        "Use named exports",
        "Detected in `src/a.ts:33-36`.",
        "",
        "## convention",
        "Wrap errors",
        "Detected in `src/b.ts:25`.",
        "",
      ].join("\n"),
    );
  });

  it("uses the singular for one candidate and a blank category falls back", () => {
    const d = buildSkillDraft("a/b", [cand({ category: "  " })]);
    expect(d.description).toBe("1 house convention extracted from a/b");
    expect(d.body).toContain("## convention\n");
  });
});
