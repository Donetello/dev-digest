import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { GitRepoSnapshotReader } from '../src/adapters/git/snapshot.js';

/**
 * `GitRepoSnapshotReader`: the tree, the files and the touch counts of ONE commit, read from the git
 * objects. Temporary repositories sit inside another directory tree on purpose; the reader must only
 * ever look at its own `.git`.
 */

const run = (cwd: string, args: string[], input?: string) =>
  execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    ...(input !== undefined ? { input } : {}),
  })
    .toString()
    .trim();

const LIMIT = 262_144;
const reader = new GitRepoSnapshotReader();

async function initRepo(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  run(dir, ['init', '-q', '-b', 'main']);
  run(dir, ['config', 'user.email', 't@example.com']);
  run(dir, ['config', 'user.name', 't']);
  run(dir, ['config', 'core.autocrlf', 'false']);
}

async function commitFile(dir: string, path: string, text: string, message: string): Promise<void> {
  await mkdir(join(dir, ...path.split('/').slice(0, -1)), { recursive: true });
  await writeFile(join(dir, ...path.split('/')), text);
  run(dir, ['add', '-A']);
  run(dir, ['commit', '-q', '-m', message]);
}

let work: string;
let repo: string;
let head: string;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-snapshot-'));
  repo = join(work, 'repo');
  await initRepo(repo);
  await commitFile(repo, 'src/api/a.ts', 'one\n', 'first');
  await commitFile(repo, 'src/api/a.ts', 'two\n', 'src/api/b.ts');
  await commitFile(repo, 'docs/Опис.md', 'кирилиця\n', 'second file');
  await commitFile(repo, 'with space/x y.ts', 'x\n', 'third file');
  await commitFile(repo, 'big/ok.txt', 'x'.repeat(LIMIT), 'edge ok');
  await commitFile(repo, 'big/over.txt', 'x'.repeat(LIMIT + 1), 'edge over');
  await commitFile(repo, 'bin/b.dat', 'a\0b', 'binary');
  // A symlink and a submodule entry, written straight into the index.
  const blob = run(repo, ['hash-object', '-w', '--stdin'], 'src/api/a.ts');
  run(repo, ['update-index', '--add', '--cacheinfo', `120000,${blob},src/link.ts`]);
  run(repo, ['update-index', '--add', '--cacheinfo', `160000,${'a'.repeat(40)},sub`]);
  run(repo, ['commit', '-q', '-m', 'link and submodule']);
  await commitFile(repo, 'src/api/a.ts', 'three\n', 'touch a again');
  // A branch with its own commit, merged with a merge commit.
  run(repo, ['checkout', '-q', '-b', 'feature']);
  await commitFile(repo, 'feature.ts', 'f\n', 'feature work');
  run(repo, ['checkout', '-q', 'main']);
  await commitFile(repo, 'main-only.ts', 'm\n', 'main work');
  run(repo, ['merge', '-q', '--no-ff', '-m', 'merge feature', 'feature']);
  head = run(repo, ['rev-parse', 'HEAD']);
  // Edits of the working tree must change nothing.
  await writeFile(join(repo, 'src', 'api', 'a.ts'), 'edited in the working tree\n');
  await writeFile(join(repo, 'untracked.ts'), 'u\n');
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('headCommit', () => {
  it('is the commit at HEAD', async () => {
    expect(await reader.headCommit(repo)).toBe(head);
  });

  it('is null without a .git and without a commit', async () => {
    expect(await reader.headCommit(join(work, 'missing'))).toBeNull();
    const empty = join(work, 'empty');
    await initRepo(empty);
    expect(await reader.headCommit(empty)).toBeNull();
  });
});

describe('listFiles', () => {
  it('lists regular files with / paths, Cyrillic and spaces intact', async () => {
    const files = await reader.listFiles(repo, head);
    const paths = files.map((f) => f.path);
    expect(paths).toContain('src/api/a.ts');
    expect(paths).toContain('docs/Опис.md');
    expect(paths).toContain('with space/x y.ts');
    expect(files.find((f) => f.path === 'big/ok.txt')?.size).toBe(LIMIT);
  });

  it('leaves out a symlink and a submodule, and the untracked file', async () => {
    const paths = (await reader.listFiles(repo, head)).map((f) => f.path);
    expect(paths).not.toContain('src/link.ts');
    expect(paths).not.toContain('sub');
    expect(paths).not.toContain('untracked.ts');
  });

  it('refuses a commit that is not a full commit id', async () => {
    expect(await reader.listFiles(repo, '--all')).toEqual([]);
    expect(await reader.listFiles(repo, 'HEAD')).toEqual([]);
  });
});

describe('readFiles', () => {
  it('reads the committed text, not the edited working tree', async () => {
    const files = (await reader.listFiles(repo, head)).filter((f) => f.path === 'src/api/a.ts' || f.path === 'docs/Опис.md');
    const texts = await reader.readFiles(repo, files, LIMIT);
    expect(texts.get('src/api/a.ts')).toBe('three\n');
    expect(texts.get('docs/Опис.md')).toBe('кирилиця\n');
  });

  it('reads 262,144 bytes and not 262,145; a binary file is absent', async () => {
    const files = (await reader.listFiles(repo, head)).filter((f) => /^(big|bin)\//.test(f.path));
    const texts = await reader.readFiles(repo, files, LIMIT);
    expect(texts.get('big/ok.txt')?.length).toBe(LIMIT);
    expect(texts.has('big/over.txt')).toBe(false);
    expect(texts.has('bin/b.dat')).toBe(false);
  });

  it('does nothing for no files', async () => {
    expect((await reader.readFiles(repo, [], LIMIT)).size).toBe(0);
  });
});

describe('touchCounts', () => {
  it('counts the commits that changed a file: src/api/a.ts in 3 commits -> 3', async () => {
    const counts = await reader.touchCounts(repo, head);
    expect(counts.get('src/api/a.ts')).toBe(3);
  });

  it('does not count a merge commit, and a commit message that looks like a path counts nothing', async () => {
    const counts = await reader.touchCounts(repo, head);
    expect(counts.get('feature.ts')).toBe(1);
    expect(counts.get('main-only.ts')).toBe(1);
    expect(counts.has('src/api/b.ts')).toBe(false);
    expect([...counts.keys()].some((k) => k.startsWith('/') || k.includes('\n'))).toBe(false);
  });

  it('counts Cyrillic and space names under their own paths', async () => {
    const counts = await reader.touchCounts(repo, head);
    expect(counts.get('docs/Опис.md')).toBe(1);
    expect(counts.get('with space/x y.ts')).toBe(1);
  });

  it('is empty for a commit that is not a full commit id', async () => {
    expect((await reader.touchCounts(repo, 'HEAD')).size).toBe(0);
  });

  describe('a shallow clone', () => {
    let upstream: string;

    beforeAll(async () => {
      upstream = join(work, 'upstream');
      await initRepo(upstream);
      await commitFile(upstream, 'a.ts', '1\n', 'c1');
      await commitFile(upstream, 'b.ts', '1\n', 'c2');
      await commitFile(upstream, 'a.ts', '2\n', 'c3');
      await commitFile(upstream, 'c.ts', '1\n', 'c4');
    });

    const shallow = async (depth: number) => {
      const dest = join(work, `shallow-${depth}`);
      run(work, ['clone', '-q', '--depth', String(depth), pathToFileURL(upstream).href, dest]);
      return dest;
    };

    it('depth 1 -> no counts', async () => {
      const dest = await shallow(1);
      const commit = (await reader.headCommit(dest))!;
      expect((await reader.touchCounts(dest, commit)).size).toBe(0);
    });

    it('depth 2 -> only the newest commit', async () => {
      const dest = await shallow(2);
      const commit = (await reader.headCommit(dest))!;
      const counts = await reader.touchCounts(dest, commit);
      expect([...counts.entries()]).toEqual([['c.ts', 1]]);
    });
  });
});
