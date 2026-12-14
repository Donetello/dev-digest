import { spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { constants } from 'node:fs';

/** A git subprocess that has not finished by then is killed and the read rejects. */
const GIT_TIMEOUT_MS = 30_000;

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
export function runGit(args: string[], input?: string): Promise<Buffer> {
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

export async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

/** Splits the output of `git cat-file --batch`: `<oid> <type> <size>\n<content>\n`, or `<oid> missing\n`. */
export function parseBatch(buf: Buffer, oids: string[]): Map<string, Buffer | null> {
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

/** A full commit id: hex only, so it can never be read as an option. */
export const FULL_COMMIT_ID = /^[0-9a-f]{40,64}$/;

/** The commit at HEAD of the repository in `gitDir`, or null (no `.git`, no commit). Never throws. */
export async function headCommitOf(gitDir: string): Promise<string | null> {
  if (!(await pathExists(gitDir))) return null;
  try {
    const commit = (await runGit([`--git-dir=${gitDir}`, 'rev-parse', '--verify', '--end-of-options', 'HEAD^{commit}']))
      .toString('utf8')
      .trim();
    return FULL_COMMIT_ID.test(commit) ? commit : null;
  } catch {
    return null;
  }
}
