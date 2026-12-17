/**
 * ast-grep adapter: what `export default x` does to `symbols.exported`, and the
 * import / export / call view of one file that the re-export resolver works on.
 */
import { describe, it, expect } from 'vitest';
import { parseModule, parseSymbols } from '../src/adapters/astgrep/index.js';

const exportedNames = (source: string) =>
  parseSymbols('src/x.ts', source)
    .filter((s) => s.exported)
    .map((s) => s.name);

describe('parseSymbols: exported', () => {
  it('counts `export default name` for a function declared above it', () => {
    expect(exportedNames('const parseType = () => 1;\nexport default parseType;\n')).toEqual(['parseType']);
    expect(exportedNames('function run() {}\nfunction other() {}\nexport default run;\n')).toEqual(['run']);
  });

  it('does not count a local function when the name in the clause comes from another file', () => {
    expect(exportedNames("function run() {}\nexport { run as go } from './other';\n")).toEqual([]);
  });
});

describe('parseModule', () => {
  it('lists the imported bindings, without the type-only ones', () => {
    const { imports } = parseModule(
      'a.ts',
      [
        "import def, { a, b as c, type T } from './x';",
        "import * as ns from '@scope/pkg';",
        "import type { U } from './types';",
        "import './side-effect';",
      ].join('\n'),
    );
    expect(imports).toEqual([
      { local: 'def', imported: 'default', source: './x' },
      { local: 'a', imported: 'a', source: './x' },
      { local: 'c', imported: 'b', source: './x' },
      { local: 'ns', imported: '*', source: '@scope/pkg' },
    ]);
  });

  it('lists every form of re-export', () => {
    const { exports } = parseModule(
      'index.ts',
      [
        "export { a, b as c, default as d, type T } from './x';",
        "export * from './star';",
        "export * as ns from './ns';",
        "export type { U } from './types';",
        "export type * from './types';",
      ].join('\n'),
    );
    expect(exports).toEqual([
      { name: 'a', imported: 'a', source: './x' },
      { name: 'c', imported: 'b', source: './x' },
      { name: 'd', imported: 'default', source: './x' },
      { name: '*', imported: '*', source: './star' },
      { name: 'ns', imported: '*', source: './ns' },
    ]);
  });

  it('lists the exports of the file itself', () => {
    const { exports } = parseModule(
      'x.ts',
      [
        'export function f() {}',
        'export class C {}',
        'export abstract class A {}',
        'export const one = 1, two = () => 2;',
        'export const { three, x: four } = make();',
        'export enum E { A }',
        'export interface I {}',
        'const local = 1;',
        'export { local, local as renamed };',
        'export default local;',
      ].join('\n'),
    );
    expect(exports).toEqual([
      { name: 'f', local: 'f' },
      { name: 'C', local: 'C' },
      { name: 'A', local: 'A' },
      { name: 'one', local: 'one' },
      { name: 'two', local: 'two' },
      { name: 'three', local: 'three' },
      { name: 'four', local: 'four' },
      { name: 'E', local: 'E' },
      { name: 'local', local: 'local' },
      { name: 'renamed', local: 'local' },
      { name: 'default', local: 'local' },
    ]);
    expect(parseModule('y.ts', 'export default function g() {}').exports).toEqual([
      { name: 'default', local: 'g' },
    ]);
    expect(parseModule('z.ts', 'export default () => 1;').exports).toEqual([]);
  });

  it('lists calls of imported names only, with the path they are written with', () => {
    const { calls } = parseModule(
      'a.tsx',
      [
        "import { run, ns, Button } from './x';",
        'run();',
        'ns.sub.go();',
        'new ns.Err();',
        'list.run();',
        'other();',
        'make().ns.go();',
        'const el = <Button.Icon />;',
      ].join('\n'),
    );
    expect(calls).toEqual([
      { path: ['run'], line: 2 },
      { path: ['ns', 'sub', 'go'], line: 3 },
      { path: ['ns', 'Err'], line: 4 },
      { path: ['Button'], line: 8 },
    ]);
  });

  it('gives an empty module for a file it does not support', () => {
    expect(parseModule('a.py', 'import x')).toEqual({ imports: [], exports: [], calls: [] });
  });
});
