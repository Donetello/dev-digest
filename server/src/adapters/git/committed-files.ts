import { join } from 'node:path';
import type { CommittedFile, CommittedFileReader } from '../../platform/ports.js';
import { FULL_COMMIT_ID, parseBatch, pathExists, runGit } from './run-git.js';

/** `<mode> <type> <object> <size>\t<path>` of `ls-tree -l -z`; size is right-aligned, `-` for trees, `BAD` for a missing blob. */
const LS_TREE_ENTRY = /^(\d{6}) (\w+) ([0-9a-f]{40,64}) +(\S+)\t([\s\S]+)$/;

/**
 * Reads the committed files of a clone from the git OBJECT database at HEAD —
 * never the working tree, so a symlink or a local edit in the (untrusted)
 * checkout cannot change what is read. `--git-dir` is always passed: the clones
 * lie inside this repository and git would otherwise climb up to it.
 */
export class GitCommittedFileReader implements CommittedFileReader {
  async readCommitted(
    clonePath: string,
    opts: { roots: readonly string[]; accept: (path: string) => boolean; maxBytes: number },
  ): Promise<{ commit: string; files: CommittedFile[] } | null> {
    const gitDir = join(clonePath, '.git');
    if (!(await pathExists(gitDir))) return null;
    const base = [`--git-dir=${gitDir}`];

    let commit: string;
    try {
      commit = (await runGit([...base, 'rev-parse', '--verify', '--end-of-options', 'HEAD^{commit}'])).toString('utf8').trim();
    } catch {
      return null;
    }
    if (!FULL_COMMIT_ID.test(commit)) return null;

    const listing = (
      await runGit([...base, 'ls-tree', '-r', '-l', '-z', '--full-tree', commit, '--', ...opts.roots])
    ).toString('utf8');

    const files: CommittedFile[] = [];
    const toRead: { index: number; oid: string }[] = [];
    for (const entry of listing.split('\0')) {
      if (!entry) continue;
      const m = LS_TREE_ENTRY.exec(entry);
      if (!m) continue;
      const [, mode, type, oid, size, path] = m as unknown as [string, string, string, string, string, string];
      if (type !== 'blob') continue; // a submodule (160000, type commit) is skipped
      if (!opts.accept(path)) continue;
      const bytes = Number(size);
      if (mode === '120000' || !/^\d+$/.test(size) || !Number.isFinite(bytes)) {
        files.push({ path, state: 'unreadable', content: null });
      } else if (bytes > opts.maxBytes) {
        files.push({ path, state: 'too_large', content: null });
      } else {
        toRead.push({ index: files.length, oid });
        files.push({ path, state: 'unreadable', content: null });
      }
    }

    if (toRead.length > 0) {
      const oids = toRead.map((r) => r.oid);
      let blobs: Map<string, Buffer | null>;
      try {
        blobs = parseBatch(await runGit([...base, 'cat-file', '--batch'], oids.join('\n') + '\n'), oids);
      } catch {
        blobs = new Map();
      }
      for (const { index, oid } of toRead) {
        const buf = blobs.get(oid);
        const file = files[index]!;
        if (!buf || buf.includes(0) || buf.length > opts.maxBytes) continue;
        files[index] = { path: file.path, state: 'ok', content: buf.toString('utf8') };
      }
    }
    return { commit, files };
  }
}
