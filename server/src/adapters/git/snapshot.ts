import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RepoSnapshotReader, SnapshotFile } from '../../platform/ports.js';
import { FULL_COMMIT_ID, headCommitOf, parseBatch, runGit } from './run-git.js';

/** `<mode> <type> <object> <size>\t<path>` of `ls-tree -l -z`; size is right-aligned, `-` for trees, `BAD` for a missing blob. */
const LS_TREE_ENTRY = /^(\d{6}) (\w+) ([0-9a-f]{40,64}) +(\S+)\t([\s\S]+)$/;

/** Regular-file modes; symlinks (120000) and submodules (160000) are left out. */
const REGULAR_FILE_MODES = new Set(['100644', '100755']);

/** A commit header in the output of `git log ... -z --format=//%H`: no path starts with `/`. */
const COMMIT_HEADER = /^\/\/([0-9a-f]{40,64})$/;

const gitDirOf = (clonePath: string): string => join(clonePath, '.git');

/** Commits that `.git/shallow` lists: the history is cut there, so such a commit seems to change every file. */
async function shallowCommits(clonePath: string): Promise<Set<string>> {
  try {
    const text = await readFile(join(gitDirOf(clonePath), 'shallow'), 'utf8');
    return new Set(text.split(/\r?\n/).map((l) => l.trim()).filter((l) => FULL_COMMIT_ID.test(l)));
  } catch {
    return new Set();
  }
}

/**
 * Reads ONE commit of a clone from the git object database. `--git-dir` is always passed (the clones
 * lie inside this repository), arguments go as an array (no shell), nothing here touches the network
 * or the working tree.
 */
export class GitRepoSnapshotReader implements RepoSnapshotReader {
  headCommit(clonePath: string): Promise<string | null> {
    return headCommitOf(gitDirOf(clonePath));
  }

  async listFiles(clonePath: string, commit: string): Promise<SnapshotFile[]> {
    if (!FULL_COMMIT_ID.test(commit)) return [];
    const listing = (
      await runGit([`--git-dir=${gitDirOf(clonePath)}`, 'ls-tree', '-r', '-l', '-z', '--full-tree', commit])
    ).toString('utf8');
    const files: SnapshotFile[] = [];
    for (const entry of listing.split('\0')) {
      if (!entry) continue;
      const m = LS_TREE_ENTRY.exec(entry);
      if (!m) continue;
      const [, mode, type, oid, size, path] = m as unknown as [string, string, string, string, string, string];
      if (type !== 'blob' || !REGULAR_FILE_MODES.has(mode) || !/^\d+$/.test(size)) continue;
      files.push({ path, size: Number(size), oid });
    }
    return files;
  }

  async readFiles(clonePath: string, files: SnapshotFile[], maxBytes: number): Promise<Map<string, string>> {
    const wanted = files.filter((f) => f.size <= maxBytes && FULL_COMMIT_ID.test(f.oid));
    const result = new Map<string, string>();
    if (wanted.length === 0) return result;
    const oids = wanted.map((f) => f.oid);
    let blobs: Map<string, Buffer | null>;
    try {
      blobs = parseBatch(await runGit([`--git-dir=${gitDirOf(clonePath)}`, 'cat-file', '--batch'], oids.join('\n') + '\n'), oids);
    } catch {
      return result;
    }
    for (const f of wanted) {
      const buf = blobs.get(f.oid);
      if (!buf || buf.includes(0) || buf.length > maxBytes) continue;
      result.set(f.path, buf.toString('utf8'));
    }
    return result;
  }

  async touchCounts(clonePath: string, commit: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (!FULL_COMMIT_ID.test(commit)) return counts;
    const cut = await shallowCommits(clonePath);
    const out = (
      await runGit([
        `--git-dir=${gitDirOf(clonePath)}`,
        'log',
        '--no-merges',
        '--no-renames',
        '--name-only',
        '-z',
        '--format=//%H',
        commit,
        '--',
      ])
    ).toString('utf8');
    // Items are split at NUL: `//<commit id>` opens a commit; the first path after it has one line break in front.
    let counted = false;
    let fresh = false;
    for (const raw of out.split('\0')) {
      const header = COMMIT_HEADER.exec(raw);
      if (header) {
        counted = !cut.has(header[1]!);
        fresh = true;
        continue;
      }
      let path = raw;
      if (fresh) {
        if (path.startsWith('\n')) path = path.slice(1);
        fresh = false;
      }
      if (!counted || path.length === 0) continue;
      counts.set(path, (counts.get(path) ?? 0) + 1);
    }
    return counts;
  }
}
