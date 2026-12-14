import { describe, it, expect } from 'vitest';
import {
  basisOf,
  buildFacts,
  filesToSearch,
  type FactsInput,
  type GraphInput,
} from '../src/modules/onboarding-tour/domain/facts.js';
import { entryPoints, scoresOf, EMPTY_GRAPH } from '../src/modules/onboarding-tour/domain/choice.js';
import { findTodo } from '../src/modules/onboarding-tour/domain/tasks.js';
import { buildDiagram } from '../src/modules/onboarding-tour/domain/diagram.js';
import { JS_TS } from '../src/modules/onboarding-tour/domain/tree.js';

/** F-2, F-7 to F-12: which files, which diagram, which tasks. */

const graph = (over: Partial<GraphInput> = {}): GraphInput => ({
  ranks: new Map(),
  edges: [],
  routes: new Map(),
  declaring: new Set(),
  touches: new Map(),
  ...over,
});

const ranks = (entries: Record<string, number>): Map<string, number> => new Map(Object.entries(entries));
const edge = (from: string, to: string) => ({ from, to });

const facts = (over: Partial<FactsInput> & { paths: string[] }) =>
  buildFacts({
    basis: 'import_graph',
    graph: graph(),
    rootFiles: new Map(),
    services: [],
    texts: new Map(),
    ...over,
  });

describe('basisOf (AC-31, AC-32, AC-33)', () => {
  it('JS/TS with one import link -> import_graph; without -> none; another language or none -> file_names', () => {
    expect(basisOf(JS_TS, graph({ edges: [edge('a.ts', 'b.ts')] }))).toBe('import_graph');
    expect(basisOf(JS_TS, graph())).toBe('none');
    expect(basisOf('Python', graph({ edges: [edge('a.py', 'b.py')] }))).toBe('file_names');
    expect(basisOf(null, graph())).toBe('file_names');
  });
});

describe('score (AC-24, EC-17, EC-19)', () => {
  it('PageRank x (1 + hotness): 0.10 in all commits -> 0.20, 0.12 in none -> 0.12', () => {
    const scores = scoresOf({ ...EMPTY_GRAPH, ranks: ranks({ 'a.ts': 0.1, 'b.ts': 0.12 }), touches: new Map([['a.ts', 4], ['b.ts', 0]]) });
    expect(scores.get('a.ts')).toBeCloseTo(0.2, 10);
    expect(scores.get('b.ts')).toBeCloseTo(0.12, 10);
  });

  it('one commit in the clone (no counts) -> the score is the PageRank', () => {
    const scores = scoresOf({ ...EMPTY_GRAPH, ranks: ranks({ 'a.ts': 0.3 }) });
    expect(scores.get('a.ts')).toBe(0.3);
  });

  it('the hotness maximum is taken over the tree, not over the indexed files', () => {
    const paths = ['src/a.ts', 'src/b.ts', 'src/hot.txt', 'src/gone.ts'];
    const f = facts({
      paths,
      graph: graph({
        ranks: ranks({ 'src/a.ts': 0.1, 'src/b.ts': 0.1, 'src/gone.ts': 0.01 }),
        edges: [edge('src/a.ts', 'src/b.ts')],
        touches: new Map([['src/a.ts', 5], ['src/b.ts', 1], ['src/hot.txt', 10], ['not/in/tree.ts', 1000]]),
      }),
    });
    // a: 0.1 * (1 + 5/10); b: 0.1 * (1 + 1/10) -> a before b although b would win without hotness
    expect(f.readingPath.map((r) => r.path).slice(0, 2)).toEqual(['src/a.ts', 'src/b.ts']);
  });

  it('equal scores are ordered by path (EC-19)', () => {
    const f = facts({
      paths: ['z.ts', 'a.ts', 'm.ts'],
      graph: graph({ ranks: ranks({ 'z.ts': 0.1, 'a.ts': 0.1, 'm.ts': 0.1 }), edges: [edge('z.ts', 'a.ts')] }),
    });
    expect(f.readingPath.map((r) => r.path)).toEqual(['a.ts', 'm.ts', 'z.ts']);
  });
});

describe('entry points (F-7)', () => {
  const ctx = (paths: string[], pkg: unknown, importedBy: string[] | null = []) => ({
    paths,
    mainLanguage: JS_TS,
    packageJson: pkg === undefined ? undefined : JSON.stringify(pkg),
    importedBy: importedBy === null ? null : new Set(importedBy),
  });

  it('names of package.json: main, module, bin (string and object), scripts start and dev', () => {
    const paths = ['package.json', 'src/server.js', 'bin/cli.js', 'lib/app.ts', 'esm/index.mjs', 'x/dev.ts'];
    expect(entryPoints(ctx(paths, { main: 'lib/app', scripts: { start: 'node src/server.js' } }), 2)).toEqual(['lib/app.ts', 'src/server.js']);
    expect(entryPoints(ctx(paths, { bin: { c: 'bin/cli.js' } }), 5)[0]).toBe('bin/cli.js');
    expect(entryPoints(ctx(paths, { bin: 'bin/cli.js' }), 5)[0]).toBe('bin/cli.js');
    expect(entryPoints(ctx(paths, { module: './esm/index.mjs' }), 1)).toEqual(['esm/index.mjs']);
    expect(entryPoints(ctx(paths, { scripts: { dev: 'tsx watch x/dev.ts' } }), 1)).toEqual(['x/dev.ts']);
  });

  it('main without an extension: tried with the known extensions, then as <value>/index.*', () => {
    expect(entryPoints(ctx(['package.json', 'lib/app.tsx'], { main: 'lib/app' }), 1)).toEqual(['lib/app.tsx']);
    expect(entryPoints(ctx(['package.json', 'lib/index.ts'], { main: 'lib' }), 1)).toEqual(['lib/index.ts']);
  });

  it('without main: index.js at the root; a file in an excluded folder is not in the tree', () => {
    expect(entryPoints(ctx(['package.json', 'index.js'], {}), 2)).toEqual(['index.js']);
    expect(entryPoints(ctx(['package.json'], { main: 'dist/index.js' }), 2)).toEqual([]);
  });

  it('typical names that no non-supporting file imports; fewest folders first, then the order of the names', () => {
    const paths = ['src/main.ts', 'server.ts', 'src/app/layout.tsx', 'a/b/index.ts', 'pages/_app.tsx', 'cli.ts'];
    expect(entryPoints(ctx(paths, undefined), 10)).toEqual(['server.ts', 'cli.ts', 'src/main.ts', 'pages/_app.tsx', 'a/b/index.ts', 'src/app/layout.tsx']);
    expect(entryPoints(ctx(paths, undefined, ['server.ts', 'cli.ts']), 10)).not.toContain('server.ts');
  });

  it('a file imported only by a test is an entry point; the simple rule has no such condition', () => {
    const paths = ['server.ts', 'test/server.test.ts'];
    const f = facts({ paths, graph: graph({ ranks: ranks({ 'server.ts': 0.5 }), edges: [edge('test/server.test.ts', 'server.ts')] }) });
    expect(f.criticalPaths[0]).toEqual({ path: 'server.ts', why: 'Entry point' });
    expect(entryPoints(ctx(['server.ts'], undefined, null), 2)).toEqual(['server.ts']);
    expect(entryPoints(ctx(['server.ts'], undefined, ['server.ts']), 2)).toEqual([]);
  });

  it('supporting files are never entry points (F-2)', () => {
    expect(entryPoints(ctx(['package.json', 'test/server.ts', 'main.config.ts'], { main: 'test/server.ts' }), 2)).toEqual([]);
  });

  it('other languages: the names of the language, fewest folders first', () => {
    const base = { mainLanguage: 'Python', packageJson: undefined, importedBy: null };
    expect(entryPoints({ ...base, paths: ['app/wsgi.py', 'manage.py', 'x/main.py', 'main.py'] }, 5)).toEqual(['main.py', 'manage.py', 'x/main.py', 'app/wsgi.py']);
    expect(entryPoints({ ...base, mainLanguage: 'Java', paths: ['src/Main.java', 'src/DemoApplication.java'] }, 5)).toEqual(['src/Main.java', 'src/DemoApplication.java']);
    expect(entryPoints({ ...base, mainLanguage: 'Rust', paths: ['src/lib.rs', 'src/main.rs'] }, 5)).toEqual(['src/main.rs', 'src/lib.rs']);
    expect(entryPoints({ ...base, mainLanguage: null, paths: ['main.py'] }, 5)).toEqual([]);
  });
});

describe('critical paths and reading path (AC-22, AC-23, EC-18, A-10)', () => {
  it('two entry points and files with 3, 2 and 1 routes -> the five paths in order, each with its reason', () => {
    const paths = ['server.ts', 'app.ts', 'r3.ts', 'r2.ts', 'r1.ts', 'util.ts'];
    const f = facts({
      paths,
      graph: graph({
        ranks: ranks({ 'server.ts': 0.2, 'app.ts': 0.2, 'r3.ts': 0.1, 'r2.ts': 0.1, 'r1.ts': 0.1, 'util.ts': 0.3 }),
        edges: [edge('server.ts', 'util.ts'), edge('r3.ts', 'util.ts'), edge('r1.ts', 'util.ts')],
        routes: new Map([['r3.ts', 3], ['r2.ts', 2], ['r1.ts', 1]]),
      }),
    });
    expect(f.criticalPaths).toEqual([
      { path: 'server.ts', why: 'Entry point' },
      { path: 'app.ts', why: 'Entry point' },
      { path: 'r3.ts', why: 'Declares 3 routes' },
      { path: 'r2.ts', why: 'Declares 2 routes' },
      { path: 'util.ts', why: 'Imported by 3 files' },
    ]);
  });

  it('types.ts with the highest PageRank, server.ts an entry point -> server.ts first, types.ts second', () => {
    const f = facts({
      paths: ['src/server.ts', 'src/types.ts', 'src/a.ts'],
      graph: graph({
        ranks: ranks({ 'src/server.ts': 0.05, 'src/types.ts': 0.5, 'src/a.ts': 0.2 }),
        edges: [edge('src/server.ts', 'src/types.ts'), edge('src/a.ts', 'src/types.ts')],
      }),
    });
    expect(f.readingPath.map((r) => r.path)).toEqual(['src/server.ts', 'src/types.ts', 'src/a.ts']);
  });

  it('reasons: singular and plural, and "Not imported by other files"', () => {
    const f = facts({
      paths: ['server.ts', 'one.ts', 'none.ts', 'route.ts', 'two.ts'],
      graph: graph({
        ranks: ranks({ 'server.ts': 0.9, 'one.ts': 0.5, 'none.ts': 0.4, 'route.ts': 0.3, 'two.ts': 0.2 }),
        edges: [edge('server.ts', 'one.ts'), edge('server.ts', 'two.ts'), edge('none.ts', 'two.ts'), edge('server.ts', 'route.ts')],
        routes: new Map([['route.ts', 1]]),
      }),
    });
    const why = Object.fromEntries(f.readingPath.map((r) => [r.path, r.why]));
    expect(why).toMatchObject({
      'server.ts': 'Entry point',
      'one.ts': 'Imported by 1 file',
      'none.ts': 'Not imported by other files',
      'route.ts': 'Declares 1 route',
      'two.ts': 'Imported by 2 files',
    });
  });

  it('import count = different importing files', () => {
    const f = facts({
      paths: ['server.ts', 'a.ts'],
      graph: graph({ ranks: ranks({ 'server.ts': 0.1, 'a.ts': 0.2 }), edges: [edge('server.ts', 'a.ts'), edge('server.ts', 'a.ts')] }),
    });
    expect(f.readingPath.find((r) => r.path === 'a.ts')?.why).toBe('Imported by 1 file');
  });

  it('no entry point: both lists consist of files by score (EC-18); at most 5 and 7', () => {
    const names = Array.from({ length: 10 }, (_, i) => `f${i}.ts`);
    const f = facts({
      paths: names,
      graph: graph({
        ranks: new Map(names.map((n, i) => [n, 0.01 * (i + 1)])),
        edges: [edge('f0.ts', 'f1.ts')],
      }),
    });
    expect(f.criticalPaths.map((c) => c.path)).toEqual(['f9.ts', 'f8.ts', 'f7.ts', 'f6.ts', 'f5.ts']);
    expect(f.readingPath).toHaveLength(7);
  });

  it('drops what is not a file of the tree (AC-20)', () => {
    const f = facts({
      paths: ['src/a.ts', 'src/b.ts'],
      graph: graph({
        ranks: ranks({ 'src/a.ts': 0.1, 'src/b.ts': 0.2, 'src/deleted.ts': 0.9, 'node_modules/x/i.js': 0.8 }),
        edges: [edge('src/a.ts', 'src/b.ts'), edge('src/deleted.ts', 'src/b.ts')],
        routes: new Map([['src/deleted.ts', 9]]),
        declaring: new Set(['src/deleted.ts']),
      }),
    });
    const all = JSON.stringify([f.criticalPaths, f.readingPath, f.firstTasks, f.nodes]);
    expect(all).not.toContain('deleted');
    expect(all).not.toContain('node_modules');
    expect(f.readingPath.find((r) => r.path === 'src/b.ts')?.why).toBe('Imported by 1 file');
  });

  it('routes of a test file are ignored; supporting files are in no list (F-2)', () => {
    const f = facts({
      paths: ['src/a.ts', 'src/b.ts', 'test/t.ts', 'src/x.test.ts', 'docs/d.ts'],
      graph: graph({
        ranks: ranks({ 'src/a.ts': 0.1, 'src/b.ts': 0.1, 'test/t.ts': 0.9, 'src/x.test.ts': 0.9, 'docs/d.ts': 0.9 }),
        edges: [edge('src/a.ts', 'src/b.ts')],
        routes: new Map([['test/t.ts', 7], ['src/b.ts', 1]]),
      }),
    });
    const listed = [...f.criticalPaths, ...f.readingPath].map((r) => r.path);
    expect(listed).not.toContain('test/t.ts');
    expect(listed).not.toContain('src/x.test.ts');
    expect(listed).not.toContain('docs/d.ts');
    expect(f.criticalPaths.find((c) => c.path === 'src/b.ts')?.why).toBe('Declares 1 route');
  });
});

describe('the simple rule (AC-32, F-9, F-10)', () => {
  const python = {
    paths: ['README.md', 'pyproject.toml', 'app/main.py', 'app/util.py', 'app/__main__.py'],
    basis: 'file_names' as const,
  };

  it('a Python repository: README, manifest, entry points, in this order', () => {
    const f = facts(python);
    expect(f.mainLanguage).toBe('Python');
    expect(f.readingPath).toEqual([
      { path: 'README.md', why: 'What the project is' },
      { path: 'pyproject.toml', why: 'Dependencies and scripts' },
      { path: 'app/__main__.py', why: 'Entry point' },
      { path: 'app/main.py', why: 'Entry point' },
    ]);
    expect(f.criticalPaths.map((c) => c.path)).toEqual(['app/__main__.py', 'app/main.py']);
    expect(f.readmePath).toBe('README.md');
  });

  it('the graph is ignored under basis file_names and none', () => {
    const g = graph({ ranks: ranks({ 'app/util.py': 1 }), edges: [edge('app/main.py', 'app/util.py')], routes: new Map([['app/util.py', 4]]) });
    expect(facts({ ...python, graph: g })).toEqual(facts({ ...python }));
    const ts = { paths: ['src/a.ts', 'src/b.ts', 'server.ts'], basis: 'none' as const };
    const withGraph = facts({ ...ts, graph: graph({ ranks: ranks({ 'src/a.ts': 1 }), edges: [edge('src/a.ts', 'src/b.ts')] }) });
    expect(withGraph.criticalPaths).toEqual([{ path: 'server.ts', why: 'Entry point' }]);
    expect(withGraph.edges).toEqual([]);
  });

  it('no README: the reading path starts with the manifest (EC-4); a skeleton no_index lists JS/TS entry points without the import condition', () => {
    const f = facts({ paths: ['package.json', 'server.ts', 'a.ts'], basis: 'none', graph: graph({ edges: [] }) });
    expect(f.readingPath.map((r) => r.path)).toEqual(['package.json', 'server.ts']);
  });

  it('no known language (EC-3): no entry points, README and nothing else', () => {
    const f = facts({ paths: ['README.md', 'notes.txt'], basis: 'file_names' });
    expect(f.mainLanguage).toBeNull();
    expect(f.readingPath).toEqual([{ path: 'README.md', why: 'What the project is' }]);
    expect(f.criticalPaths).toEqual([]);
  });

  it('several languages: the main language decides; a Go repository does not use the TS graph (EC-26)', () => {
    const paths = ['main.go', 'a.go', 'b.go', 'web/server.ts', 'web/x.ts'];
    const f = facts({ paths, basis: 'file_names', graph: graph({ ranks: ranks({ 'web/x.ts': 1 }), edges: [edge('web/server.ts', 'web/x.ts')] }) });
    expect(f.mainLanguage).toBe('Go');
    expect(f.criticalPaths).toEqual([{ path: 'main.go', why: 'Entry point' }]);
    expect(f.edges).toEqual([]);
  });
});

describe('coverage (AC-21)', () => {
  it('reports the indexed and all JS/TS files', () => {
    const paths = Array.from({ length: 6 }, (_, i) => `a/f${i}.ts`);
    const f = facts({ paths, graph: graph({ ranks: new Map(paths.slice(0, 4).map((p) => [p, 0.1])), edges: [edge('a/f0.ts', 'a/f1.ts')] }) });
    expect([f.filesIndexed, f.filesTotal, f.treeFiles]).toEqual([4, 6, 6]);
  });
});

describe('diagram (F-11, AC-30, EC-6)', () => {
  it('files of src/api import files of src/lib, compose has redis -> three boxes and one arrow', () => {
    const f = facts({
      paths: ['src/api/a.ts', 'src/api/b.ts', 'src/lib/c.ts'],
      graph: graph({ ranks: ranks({ 'src/api/a.ts': 0.1 }), edges: [edge('src/api/a.ts', 'src/lib/c.ts'), edge('src/api/b.ts', 'src/lib/c.ts')] }),
      services: [{ name: 'redis', hasImage: true, hasBuild: false, dependsOn: [] }],
    });
    expect(f.nodes).toEqual([
      { id: 'a1', label: 'src/api', kind: 'area' },
      { id: 'a2', label: 'src/lib', kind: 'area' },
      { id: 's1', label: 'redis', kind: 'service' },
    ]);
    expect(f.edges).toEqual([{ from: 'a1', to: 'a2' }]);
  });

  it('areas: first two folders, higher files belong to their folder, root files to (root); the ones with most files', () => {
    const d = buildDiagram({
      paths: ['a.ts', 'src/x.ts', 'src/y.ts', 'src/api/v1/z.ts', 'lib/q.ts', 'test/t.ts'],
      mainLanguage: JS_TS,
      edges: [],
      services: [],
    });
    expect(d.nodes.map((n) => n.label)).toEqual(['src', '(root)', 'lib', 'src/api']);
  });

  it('one box: no diagram, empty nodes and edges (A-14)', () => {
    const d = buildDiagram({ paths: ['src/a.ts'], mainLanguage: JS_TS, edges: [], services: [] });
    expect(d).toEqual({ nodes: [], edges: [] });
  });

  it('17 pairs of areas -> 16 arrows, most imports first', () => {
    const areas = Array.from({ length: 6 }, (_, i) => `d${i}`);
    const paths = areas.flatMap((a) => [`${a}/x.ts`]);
    const edges = [];
    for (const from of areas) for (const to of areas) if (from !== to) edges.push(edge(`${from}/x.ts`, `${to}/x.ts`));
    // 30 pairs; d0 -> d1 gets extra links and must stay
    edges.push(edge('d0/x.ts', 'd1/x.ts'));
    const d = buildDiagram({ paths, mainLanguage: JS_TS, edges, services: [] });
    expect(d.edges).toHaveLength(16);
    expect(d.edges[0]).toEqual({ from: 'a1', to: 'a2' });
  });

  it('exactly 17 pairs gives 16 arrows', () => {
    const areas = Array.from({ length: 5 }, (_, i) => `d${i}`);
    const paths = areas.map((a) => `${a}/x.ts`);
    const pairs: [number, number][] = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (i !== j && pairs.length < 17) pairs.push([i, j]);
    const d = buildDiagram({ paths, mainLanguage: JS_TS, edges: pairs.map(([i, j]) => edge(`d${i}/x.ts`, `d${j}/x.ts`)), services: [] });
    expect(d.edges).toHaveLength(16);
  });

  it('at most 4 services; depends_on gives an arrow; an arrow to a hidden fifth service is left out', () => {
    const svc = (name: string, dependsOn: string[] = []) => ({ name, hasImage: true, hasBuild: false, dependsOn });
    const d = buildDiagram({
      paths: [],
      mainLanguage: null,
      edges: [],
      services: [svc('web', ['db', 'fifth']), svc('db'), svc('cache'), svc('queue'), svc('fifth')],
    });
    expect(d.nodes.map((n) => n.label)).toEqual(['web', 'db', 'cache', 'queue']);
    expect(d.edges).toEqual([{ from: 's1', to: 's2' }]);
  });

  it('without import links only boxes (basis none)', () => {
    const f = facts({ paths: ['a/x.ts', 'b/y.ts'], basis: 'none' });
    expect(f.nodes).toHaveLength(2);
    expect(f.edges).toEqual([]);
  });
});

describe('findTodo (A-4)', () => {
  it('"const x = 1; // TODO" and "todo" are no signal', () => {
    expect(findTodo('const x = 1; // TODO fix\n', JS_TS)).toBeNull();
    expect(findTodo('// todo later\n// Todo\n', JS_TS)).toBeNull();
  });

  it('a line comment, a FIXME, and the real line number', () => {
    expect(findTodo('a\nb\n  // FIXME: broken\n', JS_TS)).toMatchObject({ line: 3, word: 'FIXME', text: '// FIXME: broken' });
  });

  it('a TODO inside a block comment gives a task with its real line number', () => {
    expect(findTodo('/**\n * docs\n * TODO: more\n */\ncode()\n', JS_TS)).toMatchObject({ line: 3, word: 'TODO' });
    expect(findTodo('x = 1 /* start\n still comment TODO */\nTODO outside\n', JS_TS)).toMatchObject({ line: 2 });
    expect(findTodo('/* a */ y\nTODO is code here\n', JS_TS)).toBeNull();
  });

  it('a "// TODO" inside a template literal gives no task', () => {
    expect(findTodo('const s = `\n// TODO inside\n`;\n', JS_TS)).toBeNull();
    expect(findTodo('const s = `\n// TODO inside\n`;\n// TODO real\n', JS_TS)).toMatchObject({ line: 4 });
  });

  it('a "# TODO" inside a Python docstring gives no task; a real one does', () => {
    expect(findTodo('def f():\n    """\n    # TODO in docstring\n    """\n', 'Python')).toBeNull();
    expect(findTodo("x = '''\n# TODO\n'''\n# TODO real\n", 'Python')).toMatchObject({ line: 4 });
  });

  it('comment signs by language: # for Python, Ruby, PHP; // not for Python and Ruby', () => {
    expect(findTodo('# TODO x\n', 'Python')).not.toBeNull();
    expect(findTodo('// TODO x\n', 'Python')).toBeNull();
    expect(findTodo('# TODO x\n', 'Ruby')).not.toBeNull();
    expect(findTodo('// TODO x\n', 'Ruby')).toBeNull();
    expect(findTodo('# TODO x\n', 'PHP')).not.toBeNull();
    expect(findTodo('// TODO x\n', 'PHP')).not.toBeNull();
    expect(findTodo('# TODO x\n', JS_TS)).toBeNull();
  });

  it('a quoted string ends at the end of its line; a quote in a comment does not start a string', () => {
    expect(findTodo("const a = 'it\n// TODO real\n", JS_TS)).toMatchObject({ line: 2 });
    expect(findTodo("// don't\n// TODO real\n", JS_TS)).toMatchObject({ line: 2 });
  });

  it('cuts the comment to 120 characters, not inside a surrogate pair', () => {
    const long = `// TODO ${'😀'.repeat(200)}`;
    const found = findTodo(long, JS_TS)!;
    expect(Array.from(found.text)).toHaveLength(120);
    expect(found.text).not.toMatch(/[\ud800-\udbff]$/);
  });

  it('CRLF text', () => {
    expect(findTodo('a\r\n// TODO x\r\n', JS_TS)).toMatchObject({ line: 2, text: '// TODO x' });
  });
});

describe('first tasks (F-12, AC-29, EC-21)', () => {
  const declaringGraph = (paths: string[], declaring: string[], extra: Partial<GraphInput> = {}) =>
    graph({ ranks: new Map(paths.map((p, i) => [p, 1 - i / 100])), edges: [edge(paths[0]!, paths[1]!)], declaring: new Set(declaring), ...extra });

  it('one untested important file, one TODO and no README -> three tasks in the order of F-12', () => {
    const paths = ['src/core.ts', 'src/util.ts'];
    const input = {
      paths,
      graph: declaringGraph(paths, ['src/core.ts']),
      texts: new Map([['src/util.ts', 'x\n// TODO tidy\n']]),
    };
    const f = facts(input);
    expect(f.firstTasks).toEqual([
      { title: 'Add tests for core.ts', path: 'src/core.ts', line: null, comment: null },
      { title: 'Resolve the TODO in util.ts', path: 'src/util.ts', line: 2, comment: '// TODO tidy' },
      { title: 'Write a README', path: 'README.md', line: null, comment: null },
    ]);
  });

  it('a test file of the same base name (A-11) makes a file tested', () => {
    const marks = ['test/core.test.ts', 'tests/core.spec.js', 'src/core_test.go', 'tests/test_core.py', 'src/CoreTest.java', 'src/CoreTests.java'];
    for (const mark of marks) {
      const stem = mark.includes('Core') ? 'Core' : 'core';
      const target = `src/${stem}.${mark.endsWith('.go') ? 'go' : mark.endsWith('.py') ? 'py' : mark.endsWith('.java') ? 'java' : 'ts'}`;
      const paths = ['README.md', target, mark, 'src/zz.ts'];
      const f = facts({
        paths,
        basis: 'import_graph',
        graph: declaringGraph([target, 'src/zz.ts'], [target]),
      });
      expect(f.firstTasks.map((t) => t.path), mark).not.toContain(target);
    }
  });

  it('two untested files and no TODO: both are tasks, the README task comes in the first round', () => {
    const paths = ['src/a.ts', 'src/b.ts', 'src/c.ts'];
    const f = facts({ paths, graph: declaringGraph(paths, paths) });
    expect(f.firstTasks.map((t) => t.path)).toEqual(['src/a.ts', 'README.md', 'src/b.ts']);
  });

  it('a file that declares nothing is not an untested task under the graph rule', () => {
    const paths = ['README.md', 'src/a.ts', 'src/b.ts'];
    const f = facts({ paths, graph: declaringGraph(paths.slice(1), []) });
    expect(f.firstTasks).toEqual([]);
  });

  it('only the first 20 files by score count for kind 1', () => {
    const paths = ['README.md', ...Array.from({ length: 25 }, (_, i) => `src/f${String(i).padStart(2, '0')}.ts`)];
    const code = paths.slice(1);
    const f = facts({ paths, graph: declaringGraph(code, ['src/f24.ts', 'src/f00.ts']) });
    expect(f.firstTasks.map((t) => t.path)).toEqual(['src/f00.ts']);
  });

  it('simple rule: an entry point counts, the declaration is not checked', () => {
    const f = facts({ paths: ['README.md', 'main.py', 'util.py'], basis: 'file_names' });
    expect(f.firstTasks).toEqual([{ title: 'Add tests for main.py', path: 'main.py', line: null, comment: null }]);
  });

  it('a task about a missing .env.example needs a .gitignore line that starts with .env', () => {
    const base = { paths: ['README.md', 'a.py'], basis: 'file_names' as const };
    expect(facts({ ...base, rootFiles: new Map([['.gitignore', 'node_modules\n.env\n']]) }).firstTasks.map((t) => t.title)).toContain('Describe the environment variables');
    expect(facts({ ...base, rootFiles: new Map([['.gitignore', 'node_modules\n']]) }).firstTasks.map((t) => t.title)).not.toContain('Describe the environment variables');
    expect(
      facts({ ...base, paths: [...base.paths, '.env.sample'], rootFiles: new Map([['.gitignore', '.env']]) }).firstTasks.map((t) => t.title),
    ).not.toContain('Describe the environment variables');
  });

  it('more of kind 1, then of kind 2, at most three', () => {
    const paths = ['README.md', 'src/a.ts', 'src/b.ts', 'src/c.ts'];
    const code = paths.slice(1);
    const f = facts({
      paths,
      graph: declaringGraph(code, code),
      texts: new Map([['src/b.ts', '// TODO one\n'], ['src/c.ts', '// FIXME two\n']]),
    });
    expect(f.firstTasks.map((t) => t.title)).toEqual(['Add tests for a.ts', 'Resolve the TODO in b.ts', 'Add tests for b.ts']);
  });

  it('no signal: no tasks (EC-21)', () => {
    expect(facts({ paths: ['README.md', 'a.ts', 'b.ts'], graph: graph({ ranks: ranks({ 'a.ts': 1 }), edges: [edge('a.ts', 'b.ts')] }) }).firstTasks).toEqual([]);
  });

  it('the TODO line is cut to 120 characters (comment)', () => {
    const f = facts({
      paths: ['README.md', 'src/a.ts', 'src/b.ts'],
      graph: graph({ ranks: ranks({ 'src/a.ts': 1, 'src/b.ts': 0.5 }), edges: [edge('src/a.ts', 'src/b.ts')] }),
      texts: new Map([['src/a.ts', `// TODO ${'x'.repeat(300)}`]]),
    });
    expect(f.firstTasks[0]?.comment).toHaveLength(120);
  });
});

describe('filesToSearch (F-12, kind 2)', () => {
  it('the first 200 non-supporting files by score; supporting and unranked files never', () => {
    const code = Array.from({ length: 250 }, (_, i) => `src/f${String(i).padStart(3, '0')}.ts`);
    const input = {
      paths: [...code, 'test/t.ts', 'src/unranked.ts'],
      basis: 'import_graph' as const,
      graph: graph({ ranks: new Map([...code.map((p, i) => [p, 1 - i / 1000] as const), ['test/t.ts', 5]]), edges: [edge(code[0]!, code[1]!)] }),
      rootFiles: new Map<string, string>(),
      services: [],
    };
    const files = filesToSearch(input);
    expect(files).toHaveLength(200);
    expect(files[0]).toBe('src/f000.ts');
    expect(files).not.toContain('test/t.ts');
    expect(files).not.toContain('src/unranked.ts');
  });

  it('the simple rule: files of the main language, by path', () => {
    const files = filesToSearch({
      paths: ['b.py', 'a.py', 'x.js', 'tests/t.py', 'README.md'],
      basis: 'file_names',
      graph: graph(),
      rootFiles: new Map(),
      services: [],
    });
    expect(files).toEqual(['a.py', 'b.py']);
  });
});

/** Rules F-7 to F-12 that the tests above leave open: limits, order inside a step, ties, kinds. */
describe('spec gaps: F-7 and F-9 / F-10 limits', () => {
  const ctx = (paths: string[], pkg: unknown) => ({
    paths,
    mainLanguage: JS_TS,
    packageJson: JSON.stringify(pkg),
    importedBy: new Set<string>(),
  });

  it('AC-33: an index with ranks but no import link is basis none', () => {
    expect(basisOf(JS_TS, graph({ ranks: ranks({ 'a.ts': 0.5, 'b.ts': 0.5 }) }))).toBe('none');
  });

  it('F-7 step 1: fewest folders first, then the order main, module, bin, start, dev', () => {
    const paths = ['package.json', 'esm.js', 'src/deep/app.ts', 'a/z.ts', 'a/y.ts', 'a/x.ts'];
    expect(entryPoints(ctx(paths, { main: 'src/deep/app.ts', module: 'esm.js' }), 5)).toEqual(['esm.js', 'src/deep/app.ts']);
    expect(entryPoints(ctx(paths, { main: 'a/z.ts', module: 'a/y.ts', bin: 'a/x.ts' }), 3)).toEqual(['a/z.ts', 'a/y.ts', 'a/x.ts']);
  });

  it('F-7 step 2, the same depth: the order of the names server, main, app, index, cli', () => {
    const paths = ['cli.ts', 'index.ts', 'app.ts', 'main.ts', 'server.ts'];
    expect(entryPoints({ paths, mainLanguage: JS_TS, packageJson: undefined, importedBy: new Set() }, 5)).toEqual([
      'server.ts',
      'main.ts',
      'app.ts',
      'index.ts',
      'cli.ts',
    ]);
  });

  it('F-7 other languages: the order of the names at the same depth, per language', () => {
    const base = { packageJson: undefined, importedBy: null };
    const of = (mainLanguage: string, paths: string[]) => entryPoints({ ...base, mainLanguage, paths }, 5);
    expect(of('Python', ['wsgi.py', 'manage.py', 'app.py', 'main.py', '__main__.py'])).toEqual(['__main__.py', 'main.py', 'app.py', 'manage.py', 'wsgi.py']);
    expect(of('Ruby', ['main.rb', 'app.rb'])).toEqual(['app.rb', 'main.rb']);
    expect(of('C#', ['src/Program.cs'])).toEqual(['src/Program.cs']);
    expect(of('Kotlin', ['Application.kt', 'Main.kt'])).toEqual(['Main.kt', 'Application.kt']);
    expect(of('Swift', ['main.swift'])).toEqual(['main.swift']);
    expect(of('C/C++', ['main.cpp', 'main.cc', 'main.c'])).toEqual(['main.c', 'main.cc', 'main.cpp']);
    expect(of('Go', ['cmd/x/main.go', 'main.go'])).toEqual(['main.go', 'cmd/x/main.go']);
  });

  it('F-7 names files without a language extension as entry points: config.ru (Ruby), artisan (PHP)', () => {
    const base = { packageJson: undefined, importedBy: null };
    expect(entryPoints({ ...base, mainLanguage: 'Ruby', paths: ['main.rb', 'app.rb', 'config.ru'] }, 5)).toEqual(['config.ru', 'app.rb', 'main.rb']);
    expect(entryPoints({ ...base, mainLanguage: 'PHP', paths: ['artisan', 'index.php'] }, 5)).toEqual(['index.php', 'artisan']);
  });

  it('F-9 / F-10: at most 2 entry points in the import-graph rule, the rest is not "Entry point"', () => {
    const paths = ['server.ts', 'main.ts', 'app.ts', 'cli.ts', 'lib.ts'];
    const f = facts({
      paths,
      graph: graph({
        ranks: ranks({ 'server.ts': 0.1, 'main.ts': 0.1, 'app.ts': 0.1, 'cli.ts': 0.1, 'lib.ts': 0.1 }),
        edges: [edge('server.ts', 'lib.ts')],
      }),
    });
    expect(f.criticalPaths.filter((c) => c.why === 'Entry point').map((c) => c.path)).toEqual(['server.ts', 'main.ts']);
    expect(f.readingPath.filter((c) => c.why === 'Entry point').map((c) => c.path)).toEqual(['server.ts', 'main.ts']);
    expect(f.readingPath.slice(0, 2).map((c) => c.path)).toEqual(['server.ts', 'main.ts']);
  });

  it('F-9: an entry point with routes is listed once as "Entry point"; then the 2 files with most routes; then by score', () => {
    const paths = ['server.ts', 'r1.ts', 'r2.ts', 'r3.ts', 'u.ts'];
    const f = facts({
      paths,
      graph: graph({
        ranks: ranks({ 'server.ts': 0.1, 'r1.ts': 0.1, 'r2.ts': 0.1, 'r3.ts': 0.1, 'u.ts': 0.9 }),
        edges: [edge('server.ts', 'u.ts')],
        routes: new Map([['server.ts', 4], ['r1.ts', 1], ['r2.ts', 2], ['r3.ts', 3]]),
      }),
    });
    expect(f.criticalPaths).toEqual([
      { path: 'server.ts', why: 'Entry point' },
      { path: 'r3.ts', why: 'Declares 3 routes' },
      { path: 'r2.ts', why: 'Declares 2 routes' },
      { path: 'u.ts', why: 'Imported by 1 file' },
      { path: 'r1.ts', why: 'Declares 1 route' },
    ]);
  });

  it('F-10 simple rule: the root README, the manifest, then at most 2 entry points', () => {
    const f = facts({ paths: ['README.md', 'pyproject.toml', 'main.py', 'app.py', 'manage.py'], basis: 'file_names' });
    expect(f.readingPath.map((r) => r.path)).toEqual(['README.md', 'pyproject.toml', 'main.py', 'app.py']);
    expect(f.criticalPaths.map((r) => r.path)).toEqual(['main.py', 'app.py', 'manage.py']);
  });

  it('F-9 simple rule: up to 5 entry points', () => {
    const paths = ['__main__.py', 'main.py', 'app.py', 'manage.py', 'wsgi.py', 'sub/main.py'];
    expect(facts({ paths, basis: 'file_names' }).criticalPaths.map((c) => c.path)).toEqual(['__main__.py', 'main.py', 'app.py', 'manage.py', 'wsgi.py']);
  });
});

describe('spec gaps: F-11 diagram', () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => `d${i}/x.ts`);

  it('at most 8 boxes for areas', () => {
    const d = buildDiagram({ paths: mk(10), mainLanguage: JS_TS, edges: [], services: [] });
    expect(d.nodes.filter((n) => n.kind === 'area')).toHaveLength(8);
  });

  it('an import inside one area is no arrow; an arrow to an area that has no box is left out', () => {
    const paths = [...mk(9), 'd0/y.ts'];
    const d = buildDiagram({
      paths,
      mainLanguage: JS_TS,
      edges: [edge('d0/x.ts', 'd0/y.ts'), edge('d0/x.ts', 'd8/x.ts')],
      services: [],
    });
    // d8 is the ninth area and has the fewest files here, so it is not drawn
    expect(d.nodes.map((n) => n.label)).not.toContain('d8');
    expect(d.edges).toEqual([]);
  });

  it('the 16 arrows with the most imports are kept; the pair with one import is dropped', () => {
    const areas = ['d0', 'd1', 'd2', 'd3', 'd4'];
    const paths = areas.flatMap((a) => [`${a}/x.ts`, `${a}/y.ts`]);
    const pairs = areas.flatMap((from) => areas.filter((to) => to !== from).map((to) => [from, to] as const));
    // the first pair has one import, 19 others have two; 20 pairs, 16 arrows
    const edges = pairs.flatMap(([from, to], i) =>
      i === 0 ? [edge(`${from}/x.ts`, `${to}/x.ts`)] : [edge(`${from}/x.ts`, `${to}/x.ts`), edge(`${from}/y.ts`, `${to}/y.ts`)],
    );
    const d = buildDiagram({ paths, mainLanguage: JS_TS, edges, services: [] });
    const id = (label: string) => d.nodes.find((n) => n.label === label)!.id;
    expect(d.edges).toHaveLength(16);
    expect(d.edges).not.toContainEqual({ from: id('d0'), to: id('d1') });
  });

  it('a service box has an arrow only by depends_on and the services do not mix with areas', () => {
    const s = (name: string, dependsOn: string[] = []) => ({ name, hasImage: true, hasBuild: false, dependsOn });
    const d = buildDiagram({ paths: ['a/x.ts', 'b/y.ts'], mainLanguage: JS_TS, edges: [], services: [s('web', ['db']), s('db')] });
    expect(d.nodes.map((n) => [n.label, n.kind])).toEqual([['a', 'area'], ['b', 'area'], ['web', 'service'], ['db', 'service']]);
    expect(d.edges).toHaveLength(1);
  });
});

describe('spec gaps: F-12 first tasks', () => {
  const g = (paths: string[], declaring: string[] = []) =>
    graph({ ranks: new Map(paths.map((p, i) => [p, 1 - i / 100])), edges: [edge(paths[0]!, paths[1]!)], declaring: new Set(declaring) });

  it('a FIXME is "Resolve the FIXME in ..." with path:line data', () => {
    const f = facts({ paths: ['README.md', 'src/a.ts', 'src/b.ts'], graph: g(['src/a.ts', 'src/b.ts']), texts: new Map([['src/b.ts', 'x\n\n// FIXME: bad\n']]) });
    expect(f.firstTasks).toEqual([{ title: 'Resolve the FIXME in b.ts', path: 'src/b.ts', line: 3, comment: '// FIXME: bad' }]);
  });

  it('kind 3 gives one task in the first round: a missing README wins over a missing example environment file', () => {
    const f = facts({ paths: ['src/a.ts', 'src/b.ts'], graph: g(['src/a.ts', 'src/b.ts']), rootFiles: new Map([['.gitignore', '.env\n']]) });
    expect(f.firstTasks).toEqual([{ title: 'Write a README', path: 'README.md', line: null, comment: null }]);
  });

  it('the missing example environment file is the task when README exists; its scope is .env.example', () => {
    const f = facts({ paths: ['README.md', 'src/a.ts', 'src/b.ts'], graph: g(['src/a.ts', 'src/b.ts']), rootFiles: new Map([['.gitignore', '.env.local\n']]) });
    expect(f.firstTasks).toEqual([{ title: 'Describe the environment variables', path: '.env.example', line: null, comment: null }]);
  });

  it('any README* at the root is a README: README.rst gives no "Write a README"', () => {
    const f = facts({ paths: ['README.rst', 'a.py'], basis: 'file_names' });
    expect(f.firstTasks.map((t) => t.title)).not.toContain('Write a README');
  });

  it('a TODO search takes at most one task per file and never a supporting file', () => {
    const f = facts({
      paths: ['README.md', 'src/a.ts', 'src/b.ts', 'test/t.ts'],
      graph: g(['src/a.ts', 'src/b.ts']),
      texts: new Map([['src/a.ts', '// TODO one\n// TODO two\n'], ['test/t.ts', '// TODO test\n']]),
    });
    expect(f.firstTasks).toEqual([{ title: 'Resolve the TODO in a.ts', path: 'src/a.ts', line: 1, comment: '// TODO one' }]);
  });
});
