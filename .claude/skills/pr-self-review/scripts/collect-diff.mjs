// Step 1: collect every local change relative to the base branch (commits + staged + unstaged + untracked).
// Usage: node collect-diff.mjs [--base <ref>]
// Writes <git-dir>/pr-self-review/manifest.json, prints a short summary. Never touches the working tree.
import { git, routing, resolveBase, untrackedFiles, computeDiffHash, readWorkingFile, matchAny, writeState, statePath } from './lib.mjs';

const args = process.argv.slice(2);
const baseArg = args.includes('--base') ? args[args.indexOf('--base') + 1] : undefined;
const { base, mergeBase } = resolveBase(baseArg);

// --- changed tracked files -------------------------------------------------------------------------------------------
const files = new Map();
const tokens = git(['diff', '--no-ext-diff', '--name-status', '-z', '-M', mergeBase]).split('\0').filter(Boolean);
for (let i = 0; i < tokens.length; ) {
  const status = tokens[i][0];
  if (status === 'R' || status === 'C') {
    files.set(tokens[i + 2], { path: tokens[i + 2], status, from: tokens[i + 1], addedLines: [] });
    i += 3;
  } else {
    files.set(tokens[i + 1], { path: tokens[i + 1], status, addedLines: [] });
    i += 2;
  }
}

// --- added line ranges (new-file line numbers) from a zero-context diff ------------------------------------------------
const lines = git(['diff', '--no-ext-diff', '--no-color', '-U0', '-M', mergeBase]).split('\n');
let current = null;
for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  if (l.startsWith('+++ ')) {
    const p = l.slice(4).replace(/\r$/, '').replace(/^"(.*)"$/, '$1').replace(/\t$/, '');
    current = p.startsWith('b/') ? files.get(p.slice(2)) : null;
    continue;
  }
  const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(l);
  if (!m) continue;
  const removed = m[1] === undefined ? 1 : Number(m[1]);
  const start = Number(m[2]);
  const added = m[3] === undefined ? 1 : Number(m[3]);
  if (current && added > 0) current.addedLines.push([start, start + added - 1]);
  // skip the hunk body so that content lines starting with "+++ " or "@@ " are never misread as headers
  let body = removed + added;
  while (body > 0 && i + 1 < lines.length) {
    i++;
    if (!lines[i].startsWith('\\')) body--;
  }
}

// --- untracked files count as fully added ------------------------------------------------------------------------------
for (const p of untrackedFiles()) {
  const buf = readWorkingFile(p);
  const n = buf ? buf.toString('utf8').split('\n').length : 0;
  files.set(p, { path: p, status: 'U', addedLines: n ? [[1, n]] : [] });
}

// --- classify ----------------------------------------------------------------------------------------------------------
const binaryExt = new Set(routing.binaryExtensions);
for (const f of files.values()) {
  f.added = f.addedLines.reduce((s, [a, b]) => s + b - a + 1, 0);
  f.protected = (routing.protected.find((p) => matchAny(p.paths, f.path)) || {}).kind || null;
  const ext = f.path.includes('.') ? f.path.split('.').pop().toLowerCase() : '';
  if (f.status === 'D') f.skip = 'deleted';
  else if (matchAny(routing.ignore, f.path)) f.skip = 'ignored (lock/generated/build output)';
  else if (binaryExt.has(ext)) f.skip = 'binary/media';
  else if (f.added === 0) f.skip = 'no added lines (rename/mode/deletions only)';
  else {
    const buf = readWorkingFile(f.path);
    if (!buf) f.skip = 'unreadable';
    else if (buf.subarray(0, 8000).includes(0)) f.skip = 'binary/media';
  }
  // a pure rename still matters for placement review
  if (f.skip?.startsWith('no added lines') && f.status === 'R') delete f.skip;
}

const list = [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
const manifest = {
  base,
  mergeBase,
  head: git(['rev-parse', 'HEAD']).trim(),
  branch: git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
  diffHash: computeDiffHash(mergeBase),
  collectedAt: new Date().toISOString(),
  files: list,
};
writeState('manifest.json', manifest);

const reviewable = list.filter((f) => !f.skip);
console.log(JSON.stringify({
  base,
  mergeBase: mergeBase.slice(0, 12),
  branch: manifest.branch,
  diffHash: manifest.diffHash.slice(0, 12),
  changedFiles: list.length,
  reviewableFiles: reviewable.length,
  addedLines: reviewable.reduce((s, f) => s + f.added, 0),
  skipped: list.length - reviewable.length,
  empty: list.length === 0,
  manifest: statePath('manifest.json'),
}, null, 2));
