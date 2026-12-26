import type { Finding, UnifiedDiff } from '@devdigest/shared';
import { unquoteGitPaths } from './diff.js';

/**
 * Citation grounding — the mandatory mechanical gate for diff-findings.
 *
 * A diff-finding is kept ONLY if its [start_line, end_line] range intersects a
 * real hunk in the unified diff for the same file. Findings that fail are
 * dropped (the model "hallucinated" a location).
 *
 * EXCEPTION: findings from full-file scanners (hooks / blast / onboarding) are
 * not tied to a diff hunk — they ground against the file existing in the diff
 * (or are exempted entirely). We treat `kind` in {secret_leak, lethal_trifecta,
 * phantom, hook} as full-file: they only require the file to be present.
 */

const FULL_FILE_KINDS = new Set(['secret_leak', 'lethal_trifecta', 'phantom', 'hook']);

export interface GroundingResult {
  kept: Finding[];
  dropped: { finding: Finding; reason: string }[];
}

/** Build a quick lookup of file → set of new-side line numbers covered by hunks. */
export function buildLineIndex(diff: UnifiedDiff): Map<string, Set<number>> {
  const idx = new Map<string, Set<number>>();
  for (const f of diff.files) {
    const set = new Set<number>();
    for (const h of f.hunks) {
      if (h.newLineNumbers && h.newLineNumbers.length > 0) {
        for (const n of h.newLineNumbers) set.add(n);
      } else {
        // fall back to the hunk's declared new range
        for (let n = h.newStart; n < h.newStart + Math.max(h.newLines, 1); n++) set.add(n);
      }
    }
    idx.set(f.path, set);
  }
  return idx;
}

/**
 * Does [start, end] contain any hunk line? The range comes from the MODEL and is
 * unbounded, so never iterate it blindly: walk whichever side is smaller.
 */
function rangeIntersects(lines: Set<number>, start: number, end: number): boolean {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  if (hi - lo < lines.size) {
    for (let n = lo; n <= hi; n++) if (lines.has(n)) return true;
    return false;
  }
  for (const n of lines) if (n >= lo && n <= hi) return true;
  return false;
}

/**
 * The diff file a citation names, or undefined. The model reads the raw diff, where git escapes a non-ASCII
 * name (`"b/\303\251.js"`), so a citation that names no file is tried again decoded.
 */
function citedFile(cited: string, files: Set<string>): string | undefined {
  if (files.has(cited)) return cited;
  const decoded = unquoteGitPaths(`"${cited.replace(/^"|"$/g, '')}"`);
  return [decoded, decoded.replace(/^b\//, '')].find((path) => files.has(path));
}

export interface GroundingOptions {
  /**
   * Kinds that only need their file to be in the diff (no line check). Defaults
   * to every full-file kind — right for findings from our own scanners. Narrow
   * it for findings that came from the MODEL: `kind` is model-controlled there,
   * so every kind listed here is a way to skip the line gate.
   */
  fullFileKinds?: readonly string[];
}

/**
 * Apply the grounding gate to a set of findings against a unified diff.
 * Returns the kept findings and the dropped ones with reasons (for the trace).
 */
export function groundFindings(
  findings: Finding[],
  diff: UnifiedDiff,
  options: GroundingOptions = {},
): GroundingResult {
  const fullFileKinds = options.fullFileKinds ? new Set(options.fullFileKinds) : FULL_FILE_KINDS;
  const lineIndex = buildLineIndex(diff);
  const filesInDiff = new Set(diff.files.map((f) => f.path));
  const kept: Finding[] = [];
  const dropped: { finding: Finding; reason: string }[] = [];

  for (const finding of findings) {
    const isFullFile = finding.kind ? fullFileKinds.has(finding.kind) : false;

    const file = citedFile(finding.file, filesInDiff);
    if (file === undefined) {
      dropped.push({ finding, reason: `file '${finding.file}' not present in diff` });
      continue;
    }
    // Kept under the real path: inline comments are anchored by it.
    const located = file === finding.file ? finding : { ...finding, file };

    if (isFullFile) {
      // full-file scanners only need the file to be in the diff
      kept.push(located);
      continue;
    }

    const lines = lineIndex.get(file) ?? new Set<number>();
    if (rangeIntersects(lines, finding.start_line, finding.end_line)) {
      kept.push(located);
    } else {
      dropped.push({
        finding,
        reason: `lines ${finding.start_line}-${finding.end_line} do not intersect any diff hunk in '${finding.file}'`,
      });
    }
  }

  return { kept, dropped };
}

/** Human-readable summary, e.g. "3/3 passed" used in run-trace stats. */
export function groundingSummary(result: GroundingResult): string {
  const total = result.kept.length + result.dropped.length;
  return `${result.kept.length}/${total} passed`;
}
