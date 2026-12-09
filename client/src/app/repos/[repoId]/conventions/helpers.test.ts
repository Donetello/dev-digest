import { describe, it, expect } from "vitest";
import type { ConventionCandidate } from "@devdigest/shared";
import { DEFAULT_SKILL_NAME, buildSkillDraft, decisionOf, evidenceLabel, slugifyRule, snippetFence } from "./helpers";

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

describe("slugifyRule", () => {
  it("keeps up to four meaningful words", () => {
    expect(slugifyRule("Always use async/await instead of .then() chains")).toBe("async-await-then-chains");
    expect(slugifyRule("Redis access goes through `src/lib/redis.ts` singleton")).toBe("redis-access-goes-src");
  });

  it("falls back when nothing meaningful is left", () => {
    expect(slugifyRule("Always use the")).toBe("convention");
  });
});

describe("snippetFence", () => {
  it("is longer than any backtick run in the snippet", () => {
    expect(snippetFence("const a = 1;")).toBe("```");
    expect(snippetFence("const s = `a` + ```b```;")).toBe("````");
  });
});

describe("buildSkillDraft", () => {
  it("builds the draft for two accepted candidates, with their evidence code", () => {
    const d = buildSkillDraft("acme/payments-api", [
      cand({ rule: "  Use named exports  ", evidence_snippet: "export function alpha() {\n  return 1;" }),
      cand({
        id: "c2",
        rule: "Wrap errors in AppError.",
        category: null,
        evidence_path: "src/b.ts",
        evidence_snippet: "throw new AppError('x');",
        evidence_start_line: 25,
        evidence_end_line: 25,
      }),
    ]);
    expect(d.name).toBe(DEFAULT_SKILL_NAME);
    expect(d.description).toBe("2 house conventions extracted from acme/payments-api");
    expect(d.body).toBe(
      [
        "# repo-conventions",
        "",
        "House conventions for `acme/payments-api`. Flag changes that violate any rule below and cite the offending `file:line`.",
        "",
        "## named-exports",
        "Use named exports.",
        "Category: exports",
        "",
        "Detected in `src/a.ts:33-36`:",
        "",
        "```",
        "export function alpha() {",
        "  return 1;",
        "```",
        "",
        "## wrap-errors-apperror",
        "Wrap errors in AppError.",
        "",
        "Detected in `src/b.ts:25`:",
        "",
        "```",
        "throw new AppError('x');",
        "```",
        "",
      ].join("\n"),
    );
  });

  it("uses the singular for one candidate and skips a blank category", () => {
    const d = buildSkillDraft("a/b", [cand({ category: "  " })]);
    expect(d.description).toBe("1 house convention extracted from a/b");
    expect(d.body).not.toContain("Category:");
  });

  it("makes headings unique when two rules slug the same", () => {
    const d = buildSkillDraft("a/b", [cand({ rule: "Use named exports" }), cand({ id: "c2", rule: "Named exports!" })]);
    expect(d.body).toContain("## named-exports\n");
    expect(d.body).toContain("## named-exports-2\n");
  });

  it("fences a snippet that itself contains a code fence", () => {
    const d = buildSkillDraft("a/b", [cand({ evidence_snippet: "const md = ```js```;" })]);
    expect(d.body).toContain("````\nconst md = ```js```;\n````");
  });
});
