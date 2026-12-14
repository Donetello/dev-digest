import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';
import { GitRepoSnapshotReader } from '../src/adapters/git/snapshot.js';

/** `SimpleGitClient.clone` repairs a half-broken clone and leaves a healthy one alone (AC-18). */

const run = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
    .toString()
    .trim();

const exists = (p: string) => access(p).then(() => true, () => false);

let work: string;
let upstream: string;
let cloneDir: string;
let head: string;
let counter = 0;

const freshRepo = () => ({ owner: 'acme', name: `repo${(counter += 1)}` });

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-clone-recovery-'));
  upstream = join(work, 'upstream');
  cloneDir = join(work, 'clones');
  await mkdir(upstream, { recursive: true });
  run(upstream, 'init', '-q', '-b', 'main');
  run(upstream, 'config', 'user.email', 't@example.com');
  run(upstream, 'config', 'user.name', 't');
  await writeFile(join(upstream, 'a.ts'), 'a\n');
  run(upstream, 'add', '-A');
  run(upstream, 'commit', '-q', '-m', 'init');
  head = run(upstream, 'rev-parse', 'HEAD');
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.clone, recovery', () => {
  it('clones anew when .git has no commit at HEAD', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const dest = client.clonePathFor(repo);
    await mkdir(dest, { recursive: true });
    run(dest, 'init', '-q', '-b', 'main');
    await client.clone(repo, upstream);
    expect(await new GitRepoSnapshotReader().headCommit(dest)).toBe(head);
    expect(await exists(join(dest, 'a.ts'))).toBe(true);
  });

  it('clones anew when .git has no .git/index (killed during checkout)', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const { path: dest } = await client.clone(repo, upstream);
    await rm(join(dest, '.git', 'index'));
    await rm(join(dest, 'a.ts'));
    await client.clone(repo, upstream);
    expect(await exists(join(dest, '.git', 'index'))).toBe(true);
    expect(await readFile(join(dest, 'a.ts'), 'utf8')).toMatch(/^a\r?\n$/);
  });

  it('leaves a healthy clone with an extra file alone: the file and HEAD stay', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const { path: dest } = await client.clone(repo, upstream);
    await writeFile(join(dest, 'extra.txt'), 'mine\n');
    await client.clone(repo, upstream);
    expect(await readFile(join(dest, 'extra.txt'), 'utf8')).toBe('mine\n');
    expect(await new GitRepoSnapshotReader().headCommit(dest)).toBe(head);
  });

  it('deletes nothing and rejects when git cannot be started', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const { path: dest } = await client.clone(repo, upstream);
    await writeFile(join(dest, 'extra.txt'), 'mine\n');
    const savedPath = process.env.PATH;
    process.env.PATH = '';
    try {
      await expect(client.clone(repo, upstream)).rejects.toThrow();
    } finally {
      process.env.PATH = savedPath;
    }
    expect(await readFile(join(dest, 'extra.txt'), 'utf8')).toBe('mine\n');
    expect(await new GitRepoSnapshotReader().headCommit(dest)).toBe(head);
  });

  it('two overlapping clone() calls of one repository both resolve and the clone is complete', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const results = await Promise.all([client.clone(repo, upstream), client.clone(repo, upstream)]);
    const dest = client.clonePathFor(repo);
    expect(results.map((r) => r.path)).toEqual([dest, dest]);
    expect(await exists(join(dest, '.git', 'index'))).toBe(true);
    expect(await new GitRepoSnapshotReader().headCommit(dest)).toBe(head);
    expect(await readFile(join(dest, 'a.ts'), 'utf8')).toMatch(/^a\r?\n$/);
  });

  it('checks the abort signal again when its turn comes', async () => {
    const repo = freshRepo();
    const client = new SimpleGitClient(cloneDir);
    const controller = new AbortController();
    const first = client.clone(repo, upstream);
    const second = client.clone(repo, upstream, { signal: controller.signal });
    controller.abort();
    await expect(second).rejects.toThrow();
    await first;
    expect(await new GitRepoSnapshotReader().headCommit(client.clonePathFor(repo))).toBe(head);
  });
});
