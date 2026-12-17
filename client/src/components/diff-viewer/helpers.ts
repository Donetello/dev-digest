/** Pure helpers for the DiffViewer. */
import type { IconName } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import { HUNK_HEADER_RE } from "./constants";

/**
 * A review finding to mark in the diff (new-side line range). The caller resolves the
 * presentation (colour, icon, label) so the viewer stays free of review vocabulary.
 */
export interface DiffFinding {
  /** The finding's id: the key of its inline card (`DiffFindingApi.renderCard`). */
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  /** Lower = more severe; the most severe finding wins on a shared line. */
  rank: number;
  color: string;
  icon: IconName;
  /** Short label shown at the end of the line, e.g. "blocker". */
  label: string;
  /** Tooltip of the line marker. */
  title: string;
}

/** A file (and a line of it) the user came to from outside the diff, e.g. from the PR brief. */
export interface DiffTarget {
  path: string;
  line: number | null;
}

export interface Line {
  kind: "add" | "del" | "ctx" | "hunk";
  text: string;
  oldNo?: number;
  newNo?: number;
}

/** Parse unified-diff patch text into renderable lines with old/new line numbers. */
export function parsePatch(patch: string | null | undefined): Line[] {
  if (!patch) return [];
  const out: Line[] = [];
  let oldNo = 0;
  let newNo = 0;
  for (const raw of patch.split("\n")) {
    if (raw.startsWith("@@")) {
      const m = raw.match(HUNK_HEADER_RE);
      if (m) {
        oldNo = parseInt(m[1]!, 10);
        newNo = parseInt(m[2]!, 10);
      }
      out.push({ kind: "hunk", text: raw });
    } else if (raw.startsWith("+")) {
      out.push({ kind: "add", text: raw.slice(1), newNo });
      newNo++;
    } else if (raw.startsWith("-")) {
      out.push({ kind: "del", text: raw.slice(1), oldNo });
      oldNo++;
    } else {
      out.push({ kind: "ctx", text: raw.slice(raw.startsWith(" ") ? 1 : 0), oldNo, newNo });
      oldNo++;
      newNo++;
    }
  }
  return out;
}

/** The findings of one file, most severe first. */
export function findingsForFile(findings: DiffFinding[] | undefined, path: string): DiffFinding[] {
  return (findings ?? []).filter((f) => f.path === path).sort((a, b) => a.rank - b.rank);
}

/** The most severe finding covering a rendered line (new side: added/context lines). */
export function findingForLine(ln: Line, fileFindings: DiffFinding[]): DiffFinding | null {
  if (fileFindings.length === 0 || ln.kind === "hunk" || ln.kind === "del" || ln.newNo == null) return null;
  const n = ln.newNo;
  let best: DiffFinding | null = null;
  for (const f of fileFindings) {
    if (n >= f.startLine && n <= f.endLine && (best == null || f.rank < best.rank)) best = f;
  }
  return best;
}

/** `findingForLine` for every rendered line, in order (the same object while one finding continues). */
export function findingsByLine(lines: Line[], fileFindings: DiffFinding[]): (DiffFinding | null)[] {
  return lines.map((ln) => findingForLine(ln, fileFindings));
}

/** Total additions / deletions over the files (diff header "+N −M"). */
export function diffTotals(files: Pick<PrFile, "additions" | "deletions">[]): { additions: number; deletions: number } {
  return files.reduce(
    (acc, f) => ({ additions: acc.additions + (f.additions ?? 0), deletions: acc.deletions + (f.deletions ?? 0) }),
    { additions: 0, deletions: 0 },
  );
}
