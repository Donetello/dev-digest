/* DiffPreview/helpers — the marks of a case's expectations on the new-side lines of its diff (the parser
   itself is `../case-diff`). Deleted lines have no new-side number and are never marked. */
import type { EvalExpectationInput } from "@devdigest/shared";

export type CaseDiffMark = "find" | "no_flag";

/** The marks of one new-side line of a file: the words of every expectation that covers it. */
export function marksFor(
  path: string,
  newNo: number,
  expectations: readonly Pick<EvalExpectationInput, "kind" | "file" | "start_line" | "end_line">[],
): CaseDiffMark[] {
  const marks = new Set<CaseDiffMark>();
  for (const e of expectations) {
    if (e.file === path && newNo >= e.start_line && newNo <= e.end_line) {
      marks.add(e.kind === "must_find" ? "find" : "no_flag");
    }
  }
  return [...marks];
}
