/**
 * DepCruiseGraph must return real edges (it used to return [] for every repo).
 *
 * - dependency-cruiser stats each input as `join(baseDir ?? cwd, input)`, so the
 *   absolute paths the adapter used to pass threw ENOENT, which its catch-all
 *   turned into "no edges": every index wrote `edgesWritten: 0`.
 * - Output paths must come back as repo-relative POSIX (`lib/a.ts`, as walkClone
 *   gives them), also on Windows where `path.relative` yields `lib\a.ts`.
 * - tsconfig path aliases resolve only when the parsed tsconfig is passed.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DepCruiseGraph } from '../src/adapters/depgraph/index.js';

let root: string | undefined;

afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = undefined;
});

describe('DepCruiseGraph paths', () => {
  it('returns POSIX repo-relative edges for files in subdirectories', async () => {
    root = mkdtempSync(join(tmpdir(), 'depgraph-paths-'));
    mkdirSync(join(root, 'lib', 'util'), { recursive: true });
    writeFileSync(join(root, 'lib', 'a.ts'), "import { b } from './util/b';\nexport const a = b;\n");
    writeFileSync(join(root, 'lib', 'util', 'b.ts'), 'export const b = 1;\n');

    const edges = await new DepCruiseGraph().buildEdges(root, ['lib/a.ts', 'lib/util/b.ts']);

    expect(edges).toEqual([{ from: 'lib/a.ts', to: 'lib/util/b.ts', specifiers: ['./util/b'] }]);
  }, 30_000);

  it('resolves tsconfig path aliases when the repo has a tsconfig.json', async () => {
    root = mkdtempSync(join(tmpdir(), 'depgraph-paths-'));
    mkdirSync(join(root, 'app'), { recursive: true });
    mkdirSync(join(root, 'lib'), { recursive: true });
    writeFileSync(
      join(root, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': ['./*'] } } }),
    );
    writeFileSync(join(root, 'app', 'page.tsx'), "import { b } from '@/lib/b';\nexport const p = b;\n");
    writeFileSync(join(root, 'lib', 'b.ts'), 'export const b = 1;\n');

    const edges = await new DepCruiseGraph().buildEdges(root, ['app/page.tsx', 'lib/b.ts']);

    expect(edges).toEqual([{ from: 'app/page.tsx', to: 'lib/b.ts', specifiers: ['@/lib/b'] }]);
  }, 30_000);
});
