/**
 * DepCruiseGraph must see imports between the packages of a monorepo.
 *
 * A clone has no `node_modules`, so `import … from '@scope/pkg'` never resolved
 * and the adapter dropped it: on strapi/strapi the packages looked unrelated.
 * The entry a package.json names is a build output (`./dist/index.js`) that a
 * clone does not have either, so it must lead to the source file.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DepCruiseGraph } from '../src/adapters/depgraph/index.js';

const APP = 'packages/app/src/index.ts';
const LIB = 'packages/lib/src/index.ts';

let base: string | undefined;

afterEach(() => {
  if (base) rmSync(base, { recursive: true, force: true });
  base = undefined;
});

/** Write `tree` into a fresh clone directory and return its edges as `from -> to`. */
async function edgesOf(
  tree: Record<string, string | object>,
  outside: Record<string, string> = {},
): Promise<string[]> {
  base = mkdtempSync(join(tmpdir(), 'depgraph-workspace-'));
  const root = join(base, 'clone');
  const write = (dir: string, rel: string, content: string | object) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), typeof content === 'string' ? content : JSON.stringify(content));
  };
  for (const [rel, content] of Object.entries(tree)) write(root, rel, content);
  for (const [rel, content] of Object.entries(outside)) write(base, rel, content);
  const files = Object.keys(tree).filter((f) => /\.(ts|tsx|js|mjs)$/.test(f));
  const edges = await new DepCruiseGraph().buildEdges(root, files);
  return edges.map((e) => `${e.from} -> ${e.to}`).sort();
}

const useOf = (spec: string) => `import { x } from '${spec}';\nexport const y = x;\n`;
const X = 'export const x = 1;\n';

describe('DepCruiseGraph workspace packages', () => {
  it('links an import by package name to the source of the built entry', async () => {
    const edges = await edgesOf({
      'package.json': { name: 'root', private: true, workspaces: ['packages/*'] },
      'packages/app/package.json': { name: '@scope/app' },
      [APP]: useOf('@scope/lib'),
      'packages/lib/package.json': { name: '@scope/lib', main: './dist/index.js' },
      [LIB]: X,
    });

    expect(edges).toEqual([`${APP} -> ${LIB}`]);
  }, 30_000);

  it('follows the exports map: subpath, pattern, and nothing for a path it does not export', async () => {
    const edges = await edgesOf({
      'packages/app/src/a.ts': useOf('@scope/lib/server'),
      'packages/app/src/b.ts': useOf('@scope/lib/parts/one'),
      'packages/app/src/c.ts': useOf('@scope/lib/src/secret'),
      'packages/app/src/d.ts': useOf('@scope/lib'),
      'packages/lib/package.json': {
        name: '@scope/lib',
        exports: {
          './server': { types: './dist/server/src/index.d.ts', import: './dist/server/index.mjs' },
          './parts/*': { source: './src/parts/*.ts', default: './dist/parts/*.js' },
        },
      },
      'packages/lib/server/src/index.ts': X,
      'packages/lib/src/parts/one.ts': X,
      'packages/lib/src/secret.ts': X,
      'packages/lib/src/index.ts': X,
    });

    expect(edges).toEqual([
      'packages/app/src/a.ts -> packages/lib/server/src/index.ts',
      'packages/app/src/b.ts -> packages/lib/src/parts/one.ts',
    ]);
  }, 30_000);

  it('opens a file inside a package without an exports map', async () => {
    const edges = await edgesOf({
      'packages/app/src/a.ts': useOf('lib/src/deep'),
      'packages/app/src/b.ts': useOf('lib/dist/deep'),
      'packages/lib/package.json': { name: 'lib', main: 'index.js' },
      'packages/lib/src/deep.ts': X,
    });

    expect(edges).toEqual([
      'packages/app/src/a.ts -> packages/lib/src/deep.ts',
      'packages/app/src/b.ts -> packages/lib/src/deep.ts',
    ]);
  }, 30_000);

  it('links the workspace package even when a package of that name is installed above the clone', async () => {
    // Clones live inside server/, whose own node_modules is on the lookup path.
    const edges = await edgesOf(
      {
        [APP]: useOf('lib'),
        'packages/lib/package.json': { name: 'lib', main: './dist/index.js' },
        [LIB]: X,
      },
      {
        'node_modules/lib/package.json': '{"name":"lib","main":"index.js"}',
        'node_modules/lib/index.js': 'exports.x = 1;\n',
      },
    );

    expect(edges).toEqual([`${APP} -> ${LIB}`]);
  }, 30_000);

  it('invents no edge: npm packages, similar names, a name two packages share', async () => {
    const edges = await edgesOf({
      'packages/app/src/a.ts': useOf('left-pad'),
      'packages/app/src/b.ts': useOf('@scope/lib-extra'),
      'packages/app/src/c.ts': useOf('twin'),
      'packages/lib/package.json': { name: '@scope/lib' },
      [LIB]: X,
      'packages/twin/package.json': { name: 'twin' },
      'packages/twin/src/index.ts': X,
      'fixtures/twin/package.json': { name: 'twin' },
      'fixtures/twin/src/index.ts': X,
    });

    expect(edges).toEqual([]);
  }, 30_000);

  it('keeps relative imports and lets a tsconfig alias win over a package name', async () => {
    const edges = await edgesOf({
      'tsconfig.json': {
        compilerOptions: { baseUrl: '.', paths: { '@scope/lib': ['./packages/lib/src/alias.ts'] } },
      },
      [APP]: `import { x } from '@scope/lib';\nimport { z } from './local';\nexport const y = x + z;\n`,
      'packages/app/src/local.ts': 'export const z = 1;\n',
      'packages/lib/package.json': { name: '@scope/lib', main: './dist/index.js' },
      'packages/lib/src/alias.ts': X,
      [LIB]: X,
    });

    expect(edges).toEqual([
      `${APP} -> packages/app/src/local.ts`,
      `${APP} -> packages/lib/src/alias.ts`,
    ]);
  }, 30_000);

  it('survives a package.json that is broken or of an unexpected shape', async () => {
    const edges = await edgesOf({
      [APP]: useOf('@scope/lib'),
      'packages/app/package.json': '{ not json',
      'packages/odd/package.json': '[]',
      'packages/odd/src/index.ts': X,
      'packages/none/package.json': { name: 42, exports: 7 },
      'packages/none/src/index.ts': X,
      'packages/lib/package.json': { name: '@scope/lib', main: { no: 1 }, exports: null },
      [LIB]: X,
    });

    expect(edges).toEqual([`${APP} -> ${LIB}`]);
  }, 30_000);
});
