import { describe, it, expect } from "vitest";
import { parseCaseDiff } from "./case-diff";

const DIFF = [
  "diff --git a/src/config.ts b/src/config.ts",
  "--- a/src/config.ts",
  "+++ b/src/config.ts",
  "@@ -8,6 +8,19 @@",
  " const a = 1;",
  " const b = 2;",
  "+const stripeKey = 'sk_live_x';",
  "+const other = 3;",
  "-const gone = 4;",
  " const c = 5;",
  "--- a/README.md",
  "+++ b/README.md",
  "@@ -1,1 +1,2 @@",
  " # Title",
  "+more",
  "",
].join("\n");

describe("parseCaseDiff", () => {
  it("numbers the new side and leaves deleted lines without a number", () => {
    const [file] = parseCaseDiff(DIFF);
    expect(file!.path).toBe("src/config.ts");
    const nums = file!.lines.filter((l) => l.kind !== "hunk").map((l) => ("newNo" in l ? l.newNo : null));
    expect(nums).toEqual([8, 9, 10, 11, null, 12]);
    expect(parseCaseDiff(DIFF).map((f) => f.path)).toEqual(["src/config.ts", "README.md"]);
  });

  it("returns no file for text that is not a diff", () => {
    expect(parseCaseDiff("hello")).toEqual([]);
  });
});
