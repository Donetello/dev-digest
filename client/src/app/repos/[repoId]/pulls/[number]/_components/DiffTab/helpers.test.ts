import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, SmartDiffResponse } from "@devdigest/shared";
import { groupFiles, toDiffFindings } from "./helpers";

const file = (path: string, patch = `patch of ${path}`): PrFile => ({ path, additions: 1, deletions: 0, patch });

const smart = (groups: SmartDiffResponse["groups"]): SmartDiffResponse => ({
  groups,
  split_suggestion: { too_big: false, total_lines: 0, proposed_splits: [] },
});
const sf = (path: string, finding_lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines });

const FILES = [file("pnpm-lock.yaml"), file("src/b.ts"), file("src/a.ts")];

describe("groupFiles", () => {
  it("keeps the server's order, takes the patch from pr.files and counts files with findings", () => {
    const groups = groupFiles(
      FILES,
      smart([
        { role: "core", files: [sf("src/a.ts", [3, 9]), sf("src/b.ts")] },
        { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
      ]),
    );
    expect(groups?.map((g) => g.role)).toEqual(["core", "boilerplate"]);
    expect(groups?.[0]?.files.map((f) => f.path)).toEqual(["src/a.ts", "src/b.ts"]);
    expect(groups?.[0]?.files[0]?.patch).toBe("patch of src/a.ts");
    expect(groups?.map((g) => g.filesWithFindings)).toEqual([1, 0]);
  });

  it("ignores response paths that pr.files does not have", () => {
    const groups = groupFiles(
      FILES,
      smart([
        { role: "core", files: [sf("src/a.ts"), sf("src/b.ts"), sf("src/gone.ts")] },
        { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
        { role: "docs", files: [sf("README.md")] },
      ]),
    );
    expect(groups?.map((g) => g.role)).toEqual(["core", "boilerplate"]);
    expect(groups?.[0]?.files).toHaveLength(2);
  });

  it("is null when a pr.files path is missing in the response", () => {
    expect(groupFiles(FILES, smart([{ role: "core", files: [sf("src/a.ts"), sf("src/b.ts")] }]))).toBeNull();
  });
});

const finding = (over: Partial<FindingRecord>): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded secret",
  file: "src/a.ts",
  start_line: 2,
  end_line: 3,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

describe("toDiffFindings", () => {
  it("drops dismissed findings, keeps accepted ones and carries the id", () => {
    const out = toDiffFindings(
      [
        finding({}),
        finding({ id: "f2", dismissed_at: "2026-12-10T10:00:00Z" }),
        finding({ id: "f3", severity: "WARNING", accepted_at: "2026-12-10T10:00:00Z" }),
      ],
      (sev) => `label ${sev}`,
    );
    expect(out.map((d) => d.id)).toEqual(["f1", "f3"]);
    expect(out[0]).toMatchObject({ path: "src/a.ts", startLine: 2, endLine: 3, rank: 0, label: "label CRITICAL", title: "Hardcoded secret" });
    expect(out[1]?.rank).toBe(1);
  });
});
