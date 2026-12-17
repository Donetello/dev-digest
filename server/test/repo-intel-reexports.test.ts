/**
 * The walk from a call to the file that declares the symbol, through re-exports.
 * Files are parsed by the real parser; `./name` in them means `name.ts`.
 */
import { describe, it, expect } from 'vitest';
import { astGrepCodeParser } from '../src/adapters/astgrep/index.js';
import { resolveCalls } from '../src/modules/repo-intel/pipeline/reexports.js';

/** `symbol -> declaring file` of every resolved call in app.ts. */
function resolve(files: Record<string, string>): Record<string, string> {
  const modules = new Map(
    Object.entries(files).map(([path, text]) => [path, astGrepCodeParser.parseModule(path, text)]),
  );
  const edges = [...modules].flatMap(([from, { imports, exports }]) =>
    [...imports, ...exports.filter((e) => 'source' in e)]
      .map(({ source }) => ({ from, to: `${source.replace('./', '')}.ts`, specifiers: [source] }))
      .filter((e) => e.to in files),
  );
  const calls = resolveCalls(modules, edges).filter((c) => c.fromPath === 'app.ts');
  return Object.fromEntries(calls.map((c) => [c.toSymbol, c.declFile]));
}

const X = 'export function x() {}\n';

describe('resolveCalls', () => {
  it('follows a chain of named, default and star re-exports', () => {
    expect(
      resolve({
        'app.ts': "import { x, def, deep } from './index';\nx(); def(); deep();",
        'index.ts': "export { x } from './mid';\nexport { default as def } from './def';\nexport * from './mid';",
        'mid.ts': "export * from './x';\nexport * from './deep';",
        'x.ts': X,
        'deep.ts': 'export const deep = () => 1;',
        'def.ts': 'const def = () => 1;\nexport default def;',
      }),
    ).toEqual({ x: 'x.ts', def: 'def.ts', deep: 'deep.ts' });
  });

  it('follows a name that is imported first and exported after', () => {
    expect(
      resolve({
        'app.ts': "import { x, ns } from './index';\nx(); ns.y();",
        'index.ts': "import { x } from './x';\nimport * as ns from './y';\nexport { x, ns };",
        'x.ts': X,
        'y.ts': 'export function y() {}',
      }),
    ).toEqual({ x: 'x.ts', y: 'y.ts' });
  });

  it('follows a default import of a default re-export', () => {
    expect(
      resolve({
        'app.ts': "import x from './index';\nx();",
        'index.ts': "export { default } from './x';",
        'x.ts': 'export default function x() {}',
      }),
    ).toEqual({ x: 'x.ts' });
  });

  it('follows namespaces: `export * as ns`, `import * as ns`, one inside another', () => {
    expect(
      resolve({
        'app.ts': "import { ns } from './index';\nimport * as all from './index';\nns.x(); all.outer.y();",
        'index.ts': "export * as ns from './x';\nexport * as outer from './outer';",
        'outer.ts': "export * from './y';",
        'x.ts': X,
        'y.ts': 'export function y() {}',
      }),
    ).toEqual({ x: 'x.ts', y: 'y.ts' });
  });

  it('ends on a cycle of re-exports, with and without a declaration in it', () => {
    expect(
      resolve({
        'app.ts': "import { x, ghost } from './a';\nx(); ghost();",
        'a.ts': "export * from './b';\nexport { ghost } from './b';",
        'b.ts': "export * from './a';\nexport { ghost } from './a';\nexport * from './x';",
        'x.ts': X,
      }),
    ).toEqual({ x: 'x.ts' });
  });

  it('leaves out a name that two files behind `export *` declare', () => {
    expect(
      resolve({
        'app.ts': "import { x } from './index';\nx();",
        'index.ts': "export * from './one';\nexport * from './two';",
        'one.ts': X,
        'two.ts': X,
      }),
    ).toEqual({});
  });

  it('takes one declaration reached by two ways as one', () => {
    expect(
      resolve({
        'app.ts': "import { x } from './index';\nx();",
        'index.ts': "export * from './one';\nexport * from './two';",
        'one.ts': "export * from './x';",
        'two.ts': "export * from './x';",
        'x.ts': X,
      }),
    ).toEqual({ x: 'x.ts' });
  });

  it("prefers the file's own export to the same name behind `export *`, as the language does", () => {
    expect(
      resolve({
        'app.ts': "import { x } from './index';\nx();",
        'index.ts': "export * from './other';\nexport { x } from './x';",
        'x.ts': X,
        'other.ts': X,
      }),
    ).toEqual({ x: 'x.ts' });
  });

  it('does not look behind `export *` for a name the file takes from an unknown package', () => {
    expect(
      resolve({
        'app.ts': "import { x } from './index';\nx();",
        'index.ts': "export { x } from 'npm-package';\nexport * from './x';",
        'x.ts': X,
      }),
    ).toEqual({});
  });

  it('does not pass `default` through `export *`', () => {
    expect(
      resolve({
        'app.ts': "import x from './index';\nx();",
        'index.ts': "export * from './x';",
        'x.ts': 'export default function x() {}',
      }),
    ).toEqual({});
  });

  it('invents no caller: same name from another source, a method, a renamed symbol', () => {
    const lib = { 'index.ts': "export { x } from './x';\nexport { x as renamed } from './x';", 'x.ts': X };
    // `x` comes from npm; the package that also exports an `x` is imported for something else.
    expect(
      resolve({ ...lib, 'app.ts': "import { x } from 'npm';\nimport { renamed } from './index';\nx();" }),
    ).toEqual({});
    expect(resolve({ ...lib, 'app.ts': "import { renamed } from './index';\nlist.x();" })).toEqual({});
    // A method of an imported function or object is not an export.
    expect(resolve({ ...lib, 'app.ts': "import { x } from './index';\nx.x();" })).toEqual({});
    // `references` keeps the name at the call, so a renamed symbol has no match in `symbols`.
    expect(resolve({ ...lib, 'app.ts': "import { renamed } from './index';\nrenamed();" })).toEqual({});
  });

  it('leaves out a line where one name means two files', () => {
    expect(
      resolve({
        'app.ts': "import * as a from './a';\nimport * as b from './b';\na.x(); b.x();",
        'a.ts': X,
        'b.ts': X,
      }),
    ).toEqual({});
  });
});
