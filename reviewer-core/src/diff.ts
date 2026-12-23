import type { UnifiedDiff, DiffHunk } from '@devdigest/shared';

const C_ESCAPES: Record<string, number> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13 };

/**
 * Replace git's quoted paths (`"b/\303\251.js"`: C escapes, one octal escape per
 * UTF-8 byte) in a diff header line with the names they stand for.
 */
export function unquoteGitPaths(line: string): string {
  return line.replace(/"((?:\\.|[^"\\])*)"/g, (_quoted, body: string) => {
    const bytes: number[] = [];
    for (const [, octal, char, plain] of body.matchAll(/\\([0-7]{1,3})|\\(.)|([^\\]+)/g)) {
      if (octal) bytes.push(parseInt(octal, 8));
      else if (char) bytes.push(C_ESCAPES[char] ?? char.charCodeAt(0));
      else bytes.push(...new TextEncoder().encode(plain));
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  });
}

/**
 * Minimal unified-diff parser. Extracts per-file hunks and the set of new-side
 * line numbers each hunk covers — exactly what the citation-grounding gate
 * needs (file:line must intersect a real hunk).
 *
 * Handles standard `git diff` output:
 *   diff --git a/path b/path
 *   --- a/path
 *   +++ b/path
 *   @@ -oldStart,oldLines +newStart,newLines @@
 */
export function parseUnifiedDiff(raw: string): UnifiedDiff {
  const files: UnifiedDiff['files'] = [];
  const lines = raw.split('\n');

  let current: UnifiedDiff['files'][number] | null = null;
  let hunk: DiffHunk | null = null;
  let newLineCursor = 0;
  // Lines of the current hunk still to come, as its `@@` header counts them.
  let oldLeft = 0;
  let newLeft = 0;

  const flushHunk = () => {
    if (current && hunk) current.hunks.push(hunk);
    hunk = null;
  };
  const flushFile = () => {
    flushHunk();
    if (current) files.push(current);
    current = null;
  };

  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      flushFile();
      // path resolved from +++ line below; placeholder for now
      current = { path: '', additions: 0, deletions: 0, hunks: [] };
      continue;
    }
    // Inside a hunk `+++ x` is the added line `++ x`, not a file header.
    const inHunk = hunk !== null && (oldLeft > 0 || newLeft > 0);
    if (!inHunk && line.startsWith('+++ ')) {
      if (!current) current = { path: '', additions: 0, deletions: 0, hunks: [] };
      // Not trim(): spaces belong to the name. Git adds a tab after a name with spaces; a CRLF diff adds `\r`.
      const name = line.slice(4).replace(/\r$/, '').replace(/\t$/, '');
      const p = unquoteGitPaths(name).replace(/^b\//, '');
      current.path = p === '/dev/null' ? current.path : p;
      continue;
    }
    if (!inHunk && line.startsWith('--- ')) continue;
    const hh = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hh) {
      flushHunk();
      const newStart = Number(hh[3]);
      const newLines = hh[4] ? Number(hh[4]) : 1;
      hunk = {
        file: current?.path ?? '',
        oldStart: Number(hh[1]),
        oldLines: hh[2] ? Number(hh[2]) : 1,
        newStart,
        newLines,
        newLineNumbers: [],
      };
      newLineCursor = newStart;
      oldLeft = hunk.oldLines;
      newLeft = newLines;
      continue;
    }
    if (!current || !hunk) continue;
    if (line.startsWith('+')) {
      current.additions++;
      hunk.newLineNumbers.push(newLineCursor);
      newLineCursor++;
      newLeft--;
    } else if (line.startsWith('-')) {
      current.deletions++;
      // deletion: no new-side line consumed
      oldLeft--;
    } else {
      // context line: advances new-side cursor and counts as covered
      hunk.newLineNumbers.push(newLineCursor);
      newLineCursor++;
      // `\ No newline at end of file` is on neither side.
      if (!line.startsWith('\\')) {
        oldLeft--;
        newLeft--;
      }
    }
  }
  flushFile();

  return { raw, files: files.filter((f) => f.path) };
}
