import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SimpleGitClient } from '../src/adapters/git/simple-git.js';

/**
 * Intent layer — `readFileAtRef`: a document is read from the PR's head COMMIT
 * (never the working tree), and every untrusted path/ref shape is refused with
 * `null` instead of an error.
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

const REPO = { owner: 'acme', name: 'widgets' };
const MAX = { maxBytes: 1000 };

let work: string;
let clone: string;
let client: SimpleGitClient;
let sha: string;

beforeAll(async () => {
  work = await mkdtemp(join(tmpdir(), 'dd-ref-reader-'));
  clone = join(work, 'clones', REPO.owner, REPO.name);
  await mkdir(join(clone, 'specs'), { recursive: true });
  run(clone, ['init', '-q', '-b', 'main']);
  run(clone, ['config', 'user.email', 't@example.com']);
  run(clone, ['config', 'user.name', 't']);
  await writeFile(join(clone, 'specs', 'p.md'), '# Plan\n\nthe committed text\n');
  await writeFile(join(clone, 'big.md'), 'x'.repeat(5000));
  await writeFile(join(clone, 'main.ts'), 'export {};\n');
  // A symlink entry (mode 120000) written straight into the index, so the test
  // does not depend on the OS being able to create symlinks.
  const blob = run(clone, ['hash-object', '-w', '--stdin'], 'specs/p.md');
  run(clone, ['add', '.']);
  run(clone, ['update-index', '--add', '--cacheinfo', `120000,${blob},link.md`]);
  run(clone, ['commit', '-q', '-m', 'init']);
  sha = run(clone, ['rev-parse', 'HEAD']);
  client = new SimpleGitClient(join(work, 'clones'));
});

afterAll(async () => {
  await rm(work, { recursive: true, force: true });
});

describe('SimpleGitClient.readFileAtRef', () => {
  it('returns the committed content for a full or abbreviated sha', async () => {
    expect(await client.readFileAtRef(REPO, sha, 'specs/p.md', MAX)).toBe('# Plan\n\nthe committed text\n');
    expect(await client.readFileAtRef(REPO, sha.slice(0, 8), 'specs/p.md', MAX)).toContain('the committed text');
  });

  it('reads the commit, not the working tree', async () => {
    await writeFile(join(clone, 'specs', 'p.md'), 'edited after the commit\n');
    expect(await client.readFileAtRef(REPO, sha, 'specs/p.md', MAX)).toBe('# Plan\n\nthe committed text\n');
  });

  it.each([
    ['a parent-directory path', sha, '../x.md'],
    ['a leading-dash path', sha, '-x.md'],
    ['an absolute path', sha, '/abs.md'],
    ['a pathspec magic path', sha, ':(top)specs/p.md'],
    ['a relative ref', 'HEAD~1', 'specs/p.md'],
    ['a symbolic ref', 'HEAD', 'specs/p.md'],
    ['an option-looking ref', '--output=x', 'specs/p.md'],
    ['a missing file', sha, 'specs/missing.md'],
    ['a directory', sha, 'specs'],
    ['a non-document extension', sha, 'main.ts'],
    ['an unknown commit', 'deadbeefdeadbeef', 'specs/p.md'],
  ])('returns null for %s', async (_name, ref, path) => {
    expect(await client.readFileAtRef(REPO, ref, path, MAX)).toBeNull();
  });

  it('returns null for a file above maxBytes', async () => {
    expect(await client.readFileAtRef(REPO, sha, 'big.md', MAX)).toBeNull();
    expect(await client.readFileAtRef(REPO, sha, 'big.md', { maxBytes: 10_000 })).toHaveLength(5000);
  });

  it('returns null for a symlink entry', async () => {
    expect(await client.readFileAtRef(REPO, sha, 'link.md', MAX)).toBeNull();
  });

  it('never throws for an unknown repository or an unsafe repo ref', async () => {
    expect(await client.readFileAtRef({ owner: 'acme', name: 'nope' }, sha, 'specs/p.md', MAX)).toBeNull();
    expect(await client.readFileAtRef({ owner: '..', name: 'x' }, sha, 'specs/p.md', MAX)).toBeNull();
  });
});
