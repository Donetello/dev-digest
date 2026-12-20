/* DiffPreview/helpers — an own small unified-diff parser for a case's pasted diff, and the marks of
   its expectations. A "hunk line" is any new-side line of a hunk, context included, as the grounding
   gate indexes them (spec amendment 5); deleted lines have no new-side number and are never marked. */
import type { EvalExpectationInput } from "@devdigest/shared";

export type CaseDiffLine =
  | { kind: "add" | "ctx"; text: string; newNo: number }
  | { kind: "del"; text: string }
  | { kind: "hunk"; text: string };

export interface CaseDiffFile {
  /** New-side path (`+++ b/<path>`). */
  path: string;
  lines: CaseDiffLine[];
}

export type CaseDiffMark = "find" | "no_flag";

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function stripPrefix(path: string): string {
  const p = path.split("\t")[0]!.trim();
  return p.startsWith("a/") || p.startsWith("b/") ? p.slice(2) : p;
}

export function parseCaseDiff(text: string): CaseDiffFile[] {
  const rows = text.split("\n").map((r) => (r.endsWith("\r") ? r.slice(0, -1) : r));
  if (rows[rows.length - 1] === "") rows.pop(); // the newline that ends the text
  const files: CaseDiffFile[] = [];
  let current: CaseDiffFile | null = null;
  let oldPath = "";
  let newNo = 0;
  let inHunk = false;

  for (let i = 0; i < rows.length; i++) {
    const line = rows[i]!;
    if (line.startsWith("diff --git ")) {
      current = null;
      inHunk = false;
      oldPath = "";
      continue;
    }
    // File headers: "--- old" directly followed by "+++ new" (also between two hunks' files).
    if (line.startsWith("--- ") && rows[i + 1]?.startsWith("+++ ")) {
      const from = line.slice(4);
      const to = rows[i + 1]!.slice(4);
      oldPath = from === "/dev/null" ? "" : stripPrefix(from);
      current = { path: to === "/dev/null" ? oldPath : stripPrefix(to), lines: [] };
      files.push(current);
      inHunk = false;
      i += 1;
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk) {
      if (!current) {
        current = { path: oldPath, lines: [] };
        files.push(current);
      }
      newNo = Number(hunk[1]);
      inHunk = true;
      current.lines.push({ kind: "hunk", text: line });
      continue;
    }
    if (!inHunk || !current) continue;
    const head = line[0];
    if (head === "+") {
      current.lines.push({ kind: "add", text: line, newNo });
      newNo += 1;
    } else if (head === "-") {
      current.lines.push({ kind: "del", text: line });
    } else if (head === " " || line === "") {
      current.lines.push({ kind: "ctx", text: line, newNo });
      newNo += 1;
    } else if (head !== "\\") {
      inHunk = false; // not a hunk line ("\ No newline at end of file" is skipped)
    }
  }
  return files.filter((f) => f.lines.length > 0);
}

/** Added and removed line counts per file (the Case Editor's Files tab). */
export function diffFileStats(files: readonly CaseDiffFile[]): { path: string; added: number; removed: number }[] {
  return files.map((f) => ({
    path: f.path,
    added: f.lines.filter((l) => l.kind === "add").length,
    removed: f.lines.filter((l) => l.kind === "del").length,
  }));
}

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
