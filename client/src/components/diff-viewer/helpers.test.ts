import { describe, it, expect } from "vitest";
import { diffTotals, findingForLine, findingsByLine, findingsForFile, parsePatch, type DiffFinding } from "./helpers";

const f = (o: Partial<DiffFinding>): DiffFinding => ({
  id: "f1",
  path: "src/a.ts",
  startLine: 2,
  endLine: 3,
  rank: 1,
  color: "var(--warn)",
  icon: "AlertTriangle",
  label: "warning",
  title: "A warning",
  ...o,
});

describe("diff finding markers", () => {
  const lines = parsePatch("@@ -1,2 +1,3 @@\n const a = 1;\n-const b = 2;\n+const b = 3;\n+const c = 4;");

  it("marks the new-side lines a finding covers, most severe first", () => {
    const list = [f({}), f({ startLine: 3, endLine: 3, rank: 0, label: "blocker" })];
    const marked = lines.map((ln) => findingForLine(ln, list)?.label ?? null);
    // hunk, ctx(1), del(old 2), add(2), add(3)
    expect(marked).toEqual([null, null, null, "warning", "blocker"]);
  });

  it("returns the same finding object while one finding continues, so the label shows once", () => {
    const one = f({});
    const byLine = findingsByLine(lines, [one]);
    expect(byLine[3]).toBe(one);
    expect(byLine[4]).toBe(one);
    expect(byLine[2]).toBeNull();
  });

  it("keeps only the file's findings", () => {
    expect(findingsForFile([f({}), f({ path: "other.ts" })], "src/a.ts")).toHaveLength(1);
  });

  it("sums additions and deletions over the files", () => {
    expect(
      diffTotals([
        { additions: 3, deletions: 1 },
        { additions: 2, deletions: 4 },
      ]),
    ).toEqual({ additions: 5, deletions: 5 });
  });
});
