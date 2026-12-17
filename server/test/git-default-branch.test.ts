import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

/**
 * The default branch comes from the remote's HEAD (`ls-remote --symref`), and `sync` follows any
 * branch - a clone made from `main` can be moved to `trunk`.
 */

const run = (cwd: string, args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    .toString()
    .trim();

const REPO = { owner: 'acme', name: 'widgets' };

let work: string;
let remote: string;
let seed: string;
let clones: string;
let client: SimpleGitClient;
let trunkSha: string;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-branch-'));
  remote = join(work, 'remote.git');
  seed = join(work, 'seed');
  clones = join(work, 'clones');
  await mkdir(seed, { recursive: true });
  run(work, ['init', '-q', '--bare', '-b', 'trunk', remote]);
  run(seed, ['init', '-q', '-b', 'main']);
  run(seed, ['config', 'user.email', 't@example.com']);
  run(seed, ['config', 'user.name', 't']);
  await writeFile(join(seed, 'f.txt'), 'main\n');
  run(seed, ['add', '.']);
  run(seed, ['commit', '-q', '-m', 'main']);
  run(seed, ['remote', 'add', 'origin', remote]);
  run(seed, ['push', '-q', 'origin', 'main']);
  run(seed, ['checkout', '-q', '-b', 'trunk']);
  await writeFile(join(seed, 'f.txt'), 'trunk\n');
  run(seed, ['commit', '-q', '-am', 'trunk']);
  run(seed, ['push', '-q', 'origin', 'trunk']);
  trunkSha = run(seed, ['rev-parse', 'HEAD']);
  // The clone is made from `main`, as a repository whose default branch was renamed later.
  await mkdir(join(clones, REPO.owner), { recursive: true });
  run(work, ['clone', '-q', '--depth', '1', '--branch', 'main', `file://${remote.replace(/\\/g, '/')}`, join(clones, REPO.owner, REPO.name)]);
  client = new SimpleGitClient(clones);
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient default branch', () => {
  it('reads the remote HEAD branch', async () => {
    expect(await client.remoteDefaultBranch(REPO)).toBe('trunk');
  });

  it('answers null when the remote cannot be reached', async () => {
    const dest = join(clones, REPO.owner, REPO.name);
    run(dest, ['remote', 'set-url', 'origin', join(work, 'does-not-exist.git')]);
    expect(await client.remoteDefaultBranch(REPO)).toBeNull();
    run(dest, ['remote', 'set-url', 'origin', `file://${remote.replace(/\\/g, '/')}`]);
  });

  it('answers null for a repository without a clone', async () => {
    expect(await client.remoteDefaultBranch({ owner: 'acme', name: 'absent' })).toBeNull();
  });

  it('moves a clone made from main to trunk with sync', async () => {
    const res = await client.sync(REPO, 'trunk');
    expect(res.head).toBe(trunkSha);
    expect(await client.currentHead(REPO)).toBe(trunkSha);
  });

  it('refuses a branch name that looks like an option', async () => {
    await expect(client.sync(REPO, '--upload-pack=x')).rejects.toThrow();
  });
});
