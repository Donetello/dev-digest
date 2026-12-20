import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalExpectationInput } from "@devdigest/shared";
import messages from "../../../../messages/en/eval.json";
import { DiffPreview } from "./DiffPreview";
import { diffFileStats, parseCaseDiff } from "./helpers";

afterEach(cleanup);

// New-side lines 8-23 of src/config.ts: 8,9 context, 10,11 added, 12.. context, 20 added.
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
  " const d = 6;",
  " const e = 7;",
  " const f = 8;",
  " const g = 9;",
  " const h = 10;",
  " const i = 11;",
  " const j = 12;",
  "+const added20 = 20;",
  " const k = 13;",
  "--- a/README.md",
  "+++ b/README.md",
  "@@ -1,1 +1,2 @@",
  " # Title",
  "+more",
  "",
].join("\n");

const exp = (over: Partial<EvalExpectationInput>): EvalExpectationInput => ({
  kind: "must_find",
  file: "src/config.ts",
  start_line: 10,
  end_line: 11,
  ...over,
});

function marked(container: HTMLElement): Record<string, string> {
  const out: Record<string, string> = {};
  container.querySelectorAll<HTMLElement>("[data-mark]").forEach((row) => {
    out[row.getAttribute("data-new-no") ?? "?"] = within(row).getAllByText(/find|no flag/)[0]!.textContent ?? "";
  });
  return out;
}

function renderPreview(expectations: EvalExpectationInput[]) {
  const ui = (e: EvalExpectationInput[]) => (
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <DiffPreview diff={DIFF} expectations={e} />
    </NextIntlClientProvider>
  );
  const view = render(ui(expectations));
  return { ...view, again: (e: EvalExpectationInput[]) => view.rerender(ui(e)) };
}

describe("parseCaseDiff", () => {
  it("numbers the new side and leaves deleted lines without a number", () => {
    const [file] = parseCaseDiff(DIFF);
    expect(file!.path).toBe("src/config.ts");
    const nums = file!.lines.filter((l) => l.kind !== "hunk").map((l) => ("newNo" in l ? l.newNo : null));
    expect(nums.slice(0, 5)).toEqual([8, 9, 10, 11, null]);
    expect(diffFileStats(parseCaseDiff(DIFF))).toEqual([
      { path: "src/config.ts", added: 3, removed: 1 },
      { path: "README.md", added: 1, removed: 0 },
    ]);
  });

  it("returns no file for text that is not a diff", () => {
    expect(parseCaseDiff("hello")).toEqual([]);
  });
});

describe("DiffPreview (AC-92)", () => {
  it("marks must_find 10-11 and must_not_flag 20 and nothing else", () => {
    const { container } = renderPreview([
      exp({ kind: "must_find", start_line: 10, end_line: 11 }),
      exp({ kind: "must_not_flag", start_line: 20, end_line: 20 }),
    ]);
    expect(marked(container)).toEqual({ "10": "find", "11": "find", "20": "no flag" });
  });

  it("marks a context line inside the range, never a deleted line", () => {
    const { container } = renderPreview([exp({ start_line: 9, end_line: 12 })]);
    expect(Object.keys(marked(container))).toEqual(["9", "10", "11", "12"]);
    // line 9 is context, the deleted line between 11 and 12 has no number and no mark
    expect(container.querySelectorAll("[data-mark]")).toHaveLength(4);
  });

  it("ignores an expectation of another file and moves the mark when the lines change", () => {
    const { container, again } = renderPreview([exp({ file: "README.md" })]);
    expect(marked(container)).toEqual({});
    again([exp({ start_line: 12, end_line: 12 })]);
    expect(marked(container)).toEqual({ "12": "find" });
  });

  it("shows the diff as plain text in a named, keyboard-scrollable region", () => {
    renderPreview([]);
    const region = screen.getByRole("region", { name: "Diff preview" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByText("+const stripeKey = 'sk_live_x';")).toBeInTheDocument();
    expect(within(region).getByText("▸ README.md")).toBeInTheDocument();
  });
});
