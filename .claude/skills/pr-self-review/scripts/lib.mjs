// Shared helpers for pr-self-review scripts and .claude/hooks/pr-review-gate.mjs.
// Read-only towards the working tree: the only thing ever written is state under <git-dir>/pr-self-review/.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function git(args, { cwd, allowFail = false } = {}) {
  try {
    return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
      cwd: cwd || ROOT,
      encoding: 'utf8',
      maxBuffer: 512 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed: ${String(e.stderr || e.message).trim()}`);
  }
}

export const ROOT = resolve(git(['rev-parse', '--show-toplevel'], { cwd: SKILL_DIR }).trim());
export const STATE_DIR = join(resolve(ROOT, git(['rev-parse', '--absolute-git-dir']).trim()), 'pr-self-review');
export const routing = JSON.parse(readFileSync(join(SKILL_DIR, 'routing.json'), 'utf8'));

export const statePath = (name) => join(STATE_DIR, name);
export function readState(name) {
  const p = statePath(name);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}
export function writeState(name, data) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(statePath(name), JSON.stringify(data, null, 2));
}

export function fail(msg) {
  process.stderr.write(`pr-self-review: ${msg}\n`);
  process.exit(1);
}

// ---- globs -------------------------------------------------------------------------------------------------------
const globCache = new Map();
export function globToRegExp(glob) {
  if (globCache.has(glob)) return globCache.get(glob);
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if (c === '{') re += '(?:';
    else if (c === '}') re += ')';
    else if (c === ',') re += '|';
    else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  const out = new RegExp(`^${re}$`);
  globCache.set(glob, out);
  return out;
}
export const matchAny = (globs, path) => (globs || []).some((g) => globToRegExp(g).test(path));

// ---- base / diff -------------------------------------------------------------------------------------------------
export function resolveBase(requested) {
  const candidates = [requested, routing.baseRef, routing.baseBranch].filter(Boolean);
  for (const ref of candidates) {
    if (git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFail: true })) {
      const mergeBase = git(['merge-base', 'HEAD', ref], { allowFail: true });
      if (mergeBase) return { base: ref, mergeBase: mergeBase.trim() };
    }
    if (ref === requested) fail(`base ref "${requested}" not found or has no common ancestor with HEAD`);
  }
  fail(`no base ref found (tried ${candidates.join(', ')}); pass --base <ref>`);
}

export function untrackedFiles() {
  return git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean);
}

/** Fingerprint of everything a PR from this checkout would contain: commits + staged + unstaged + untracked. */
export function computeDiffHash(mergeBase) {
  const h = createHash('sha256');
  h.update(git(['diff', '--no-ext-diff', '--no-color', '-M', mergeBase]));
  for (const p of untrackedFiles().sort()) {
    h.update(`\0untracked:${p}\0`);
    try { h.update(readFileSync(join(ROOT, p))); } catch { /* unreadable: path alone still counts */ }
  }
  return h.digest('hex');
}

export function isEmptyDiff(mergeBase) {
  return git(['diff', '--no-ext-diff', '--name-only', mergeBase]).trim() === '' && untrackedFiles().length === 0;
}

export function readWorkingFile(path) {
  try { return readFileSync(join(ROOT, path)); } catch { return null; }
}

export const inRanges = (ranges, line) => (ranges || []).some(([a, b]) => line >= a && line <= b);
