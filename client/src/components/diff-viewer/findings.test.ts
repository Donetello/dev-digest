import { describe, it, expect } from "vitest";
import { keysForLine } from "./comments";
import { partitionFindings } from "./findings";
import { parsePatch, type DiffFinding } from "./helpers";

const f = (id: string, startLine: number): DiffFinding => ({
  id,
  path: "src/a.ts",
  startLine,
  endLine: startLine,
  rank: 0,
  color: "var(--crit)",
  icon: "AlertOctagon",
  label: "blocker",
  title: id,
});

// ctx(1) del(old 2) add(2) add(3); the old line 2 is on the LEFT side only
const lines = parsePatch("@@ -1,2 +1,3 @@\n const a = 1;\n-const b = 2;\n+const b = 3;\n+const c = 4;");
const rendered = new Set(lines.flatMap(keysForLine));

describe("partitionFindings", () => {
  it("anchors findings on add and context lines under RIGHT:<line>", () => {
    const { byKey, offDiff } = partitionFindings([f("ctx", 1), f("add", 3)], rendered);
    expect(byKey.get("RIGHT:1")?.map((x) => x.id)).toEqual(["ctx"]);
    expect(byKey.get("RIGHT:3")?.map((x) => x.id)).toEqual(["add"]);
    expect(offDiff).toEqual([]);
  });

  it("puts findings outside the hunks into offDiff, and keeps the input order per line", () => {
    const { byKey, offDiff } = partitionFindings([f("a", 3), f("far", 99), f("b", 3)], rendered);
    expect(byKey.get("RIGHT:3")?.map((x) => x.id)).toEqual(["a", "b"]);
    expect(offDiff.map((x) => x.id)).toEqual(["far"]);
  });

  it("a finding on a line that exists only on the deleted side is off the diff", () => {
    const onlyLeft = new Set(["LEFT:2"]);
    expect(partitionFindings([f("del", 2)], onlyLeft).offDiff.map((x) => x.id)).toEqual(["del"]);
  });

  it("no rendered lines: everything is off the diff", () => {
    const { byKey, offDiff } = partitionFindings([f("a", 1), f("b", 2)], new Set());
    expect(byKey.size).toBe(0);
    expect(offDiff).toHaveLength(2);
  });
});
