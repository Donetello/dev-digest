import { describe, it, expect } from "vitest";
import { lineDiff } from "./line-diff";

describe("lineDiff", () => {
  it("equal texts are all same lines", () => {
    expect(lineDiff("a\nb", "a\nb")).toEqual([
      { kind: "same", text: "a" },
      { kind: "same", text: "b" },
    ]);
  });

  it("a changed line is a deletion followed by an addition", () => {
    expect(lineDiff("a\nb", "a\nc")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "add", text: "c" },
    ]);
  });

  it("an empty before makes every line an addition", () => {
    expect(lineDiff("", "x\ny")).toEqual([
      { kind: "add", text: "x" },
      { kind: "add", text: "y" },
    ]);
  });

  it("CRLF and LF are the same line ending", () => {
    expect(lineDiff("a\r\nb", "a\nb").every((l) => l.kind === "same")).toBe(true);
  });

  it("keeps common lines around an inserted block", () => {
    expect(lineDiff("# T\n## A\n- a", "# T\n## A\n- a\n## B\n- b").map((l) => l.kind)).toEqual([
      "same", "same", "same", "add", "add",
    ]);
  });
});
