import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitCommittedFileReader } from '../src/adapters/git/committed-files.js';

/**
 * `GitCommittedFileReader`: documents are read from the git OBJECTS of HEAD, never the working
 * tree. A temporary repository sits inside another directory tree on purpose; the reader must
 * only ever look at its own `.git`.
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

const ROOTS = ['specs', 'docs', 'insights'] as const;
const accept = (p: string) => /\.md$/i.test(p) && ROOTS.some((r) => p.startsWith(`${r}/`));
const LIMIT = 262_144;
const read = (path: string) => new GitCommittedFileReader().readCommitted(path, { roots: ROOTS, accept, maxBytes: LIMIT });

let work: string;
let clone: string;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-committed-'));
  clone = join(work, 'clone');
  await mkdir(join(clone, 'specs', 'x'), { recursive: true });
  await mkdir(join(clone, 'docs'), { recursive: true });
  await mkdir(join(clone, 'server', 'specs'), { recursive: true });
  run(clone, ['init', '-q', '-b', 'main']);
  run(clone, ['config', 'user.email', 't@example.com']);
  run(clone, ['config', 'user.name', 't']);
  run(clone, ['config', 'core.autocrlf', 'true']);
  await writeFile(join(clone, 'specs', 'a.md'), 'line one\nline two\n');
  await writeFile(join(clone, 'specs', 'x', 'b.MD'), 'nested\n');
  await writeFile(join(clone, 'docs', 'Опис.md'), 'кирилиця\n');
  await writeFile(join(clone, 'docs', 'binary.md'), Buffer.from([0x61, 0x00, 0x62]));
  await writeFile(join(clone, 'docs', 'edge-ok.md'), 'x'.repeat(LIMIT));
  await writeFile(join(clone, 'docs', 'edge-big.md'), 'x'.repeat(LIMIT + 1));
  await writeFile(join(clone, 'docs', 'gone.md'), 'will be deleted from the object store\n');
  await writeFile(join(clone, 'specs', 'e.txt'), 'not markdown');
  await writeFile(join(clone, 'README.md'), 'root');
  await writeFile(join(clone, 'server', 'specs', 'd.md'), 'nested root');
  const blob = run(clone, ['hash-object', '-w', '--stdin'], 'specs/a.md');
  run(clone, ['add', '.']);
  run(clone, ['update-index', '--add', '--cacheinfo', `120000,${blob},docs/link.md`]);
  run(clone, ['commit', '-q', '-m', 'init']);
  // Delete one blob from the object store: git still lists it, but its size is unknown.
  const oid = run(clone, ['rev-parse', 'HEAD:docs/gone.md']);
  await rm(join(clone, '.git', 'objects', oid.slice(0, 2), oid.slice(2)), { force: true });
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('GitCommittedFileReader.readCommitted', () => {
  it('lists the accepted files with their committed text, nested folders with "/"', async () => {
    const res = await read(clone);
    expect(res?.commit).toBe(run(clone, ['rev-parse', 'HEAD']));
    const byPath = new Map(res!.files.map((f) => [f.path, f]));
    expect([...byPath.keys()].sort()).toEqual(
      [
        'docs/edge-big.md',
        'docs/edge-ok.md',
        'docs/gone.md',
        'docs/link.md',
        'docs/binary.md',
        'docs/Опис.md',
        'specs/a.md',
        'specs/x/b.MD',
      ].sort(),
    );
    expect(byPath.get('docs/Опис.md')).toMatchObject({ state: 'ok', content: 'кирилиця\n' });
    expect(byPath.get('specs/x/b.MD')).toMatchObject({ state: 'ok', content: 'nested\n' });
  });

  it('marks a symlink, a NUL byte and a deleted blob unreadable, without content', async () => {
    const res = await read(clone);
    for (const path of ['docs/link.md', 'docs/binary.md', 'docs/gone.md']) {
      expect(res!.files.find((f) => f.path === path)).toEqual({ path, state: 'unreadable', content: null });
    }
  });

  it('accepts 262,144 bytes and refuses 262,145 as too_large', async () => {
    const res = await read(clone);
    expect(res!.files.find((f) => f.path === 'docs/edge-ok.md')).toMatchObject({ state: 'ok' });
    expect(res!.files.find((f) => f.path === 'docs/edge-big.md')).toEqual({
      path: 'docs/edge-big.md',
      state: 'too_large',
      content: null,
    });
  });

  it('returns the committed text, not the edited working tree (autocrlf=true)', async () => {
    await writeFile(join(clone, 'specs', 'a.md'), 'edited after the commit\r\n');
    const res = await read(clone);
    expect(res!.files.find((f) => f.path === 'specs/a.md')?.content).toBe('line one\nline two\n');
  });

  it('answers null for a missing directory and for a directory without .git inside another repository', async () => {
    expect(await read(join(work, 'nope'))).toBeNull();
    const inner = join(clone, 'server');
    expect(await read(inner)).toBeNull();
  });
});
