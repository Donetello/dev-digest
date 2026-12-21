import type { UnifiedDiff } from '@devdigest/shared';
import type { Expectation } from './types.js';

/**
 * Case content rules (pure). The line rule is the one of the grounding gate
 * (`buildLineIndex` in reviewer-core): a hunk covers its new-side lines,
 * context lines included.
 */

export function hunkLines(diff: UnifiedDiff): Map<string, Set<number>> {
  const idx = new Map<string, Set<number>>();
  for (const f of diff.files) {
    const set = new Set<number>();
    for (const h of f.hunks) {
      if (h.newLineNumbers && h.newLineNumbers.length > 0) {
        for (const n of h.newLineNumbers) set.add(n);
      } else {
        for (let n = h.newStart; n < h.newStart + Math.max(h.newLines, 1); n++) set.add(n);
      }
    }
    idx.set(f.path, set);
  }
  return idx;
}

/** Does [start, end] contain a hunk line? Walks the smaller side. */
function rangeHitsLines(lines: Set<number>, start: number, end: number): boolean {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  if (hi - lo < lines.size) {
    for (let n = lo; n <= hi; n++) if (lines.has(n)) return true;
    return false;
  }
  for (const n of lines) if (n >= lo && n <= hi) return true;
  return false;
}

export type CaseContentCode = 'invalid_diff' | 'expectation_out_of_diff' | 'conflicting_expectations';
export type CaseContentCheck = { ok: true } | { ok: false; code: CaseContentCode; index?: number };

type Range = { file: string; start_line: number; end_line: number };

/** Same file and overlapping [start_line, end_line], both ends included. */
export function rangesOverlap(a: Range, b: Range): boolean {
  return a.file === b.file && a.start_line <= b.end_line && b.start_line <= a.end_line;
}

export function validateCaseContent(
  diff: UnifiedDiff,
  expectations: Pick<Expectation, 'kind' | 'file' | 'start_line' | 'end_line'>[],
): CaseContentCheck {
  if (diff.files.length === 0) return { ok: false, code: 'invalid_diff' };

  const lines = hunkLines(diff);
  for (let i = 0; i < expectations.length; i++) {
    const e = expectations[i]!;
    const set = lines.get(e.file);
    if (!set || !rangeHitsLines(set, e.start_line, e.end_line)) {
      return { ok: false, code: 'expectation_out_of_diff', index: i };
    }
  }

  for (let i = 0; i < expectations.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = expectations[i]!;
      const b = expectations[j]!;
      if (a.kind !== b.kind && rangesOverlap(a, b)) {
        return { ok: false, code: 'conflicting_expectations', index: i };
      }
    }
  }
  return { ok: true };
}
