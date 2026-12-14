import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import type { CommittedFile, CommittedFileReader } from '../../platform/ports.js';

/** A git subprocess that has not finished by then is killed and the read rejects. */
const GIT_TIMEOUT_MS = 30_000;

/** `<mode> <type> <object> <size>\t<path>` of `ls-tree -l -z`; size is right-aligned, `-` for trees, `BAD` for a missing blob. */
const LS_TREE_ENTRY = /^(\d{6}) (\w+) ([0-9a-f]{40,64}) +(\S+)\t([\s\S]+)$/;

/** Only the environment git needs; nothing of the server's own (tokens, editors, pagers). */
const GIT_ENV_KEYS = ['PATH', 'HOME', 'USERPROFILE', 'SYSTEMROOT', 'LANG', 'LC_ALL', 'TMPDIR', 'TEMP', 'TMP'] as const;

function gitEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
  for (const key of GIT_ENV_KEYS) {
    const v = process.env[key];
    if (v !== undefined) env[key] = v;
  }
  return env;
}

/** Runs `git` (no shell, argument array), feeds `input` to stdin and returns stdout. */
function runGit(args: string[], input?: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { env: gitEnv(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    const out: Buffer[] = [];
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      done(() => reject(new Error('git timed out')));
    }, GIT_TIMEOUT_MS);
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stderr.on('data', () => {});
    child.on('error', (err) => done(() => reject(err)));
    child.on('close', (code) =>
      done(() => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`git exited with ${code}`)))),
    );
    child.stdin.on('error', () => {});
    child.stdin.end(input ?? '');
  });
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** Splits the output of `git cat-file --batch`: `<oid> <type> <size>\n<content>\n`, or `<oid> missing\n`. */
function parseBatch(buf: Buffer, oids: string[]): Map<string, Buffer | null> {
  const result = new Map<string, Buffer | null>();
  let pos = 0;
  for (const oid of oids) {
    const nl = buf.indexOf(0x0a, pos);
    if (nl < 0) break;
    const header = buf.subarray(pos, nl).toString('latin1').split(' ');
    pos = nl + 1;
    if (header[1] === 'missing' || header[1] === undefined) {
      result.set(oid, null);
      continue;
    }
    const size = Number(header[2]);
    if (header[1] !== 'blob' || !Number.isInteger(size) || pos + size > buf.length) {
      result.set(oid, null);
      if (Number.isInteger(size)) pos += size + 1;
      continue;
    }
    result.set(oid, buf.subarray(pos, pos + size));
    pos += size + 1;
  }
  return result;
}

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
    if (!(await exists(gitDir))) return null;
    const base = [`--git-dir=${gitDir}`];

    let commit: string;
    try {
      commit = (await runGit([...base, 'rev-parse', '--verify', '--end-of-options', 'HEAD^{commit}'])).toString('utf8').trim();
    } catch {
      return null;
    }
    if (!/^[0-9a-f]{40,64}$/.test(commit)) return null;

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
