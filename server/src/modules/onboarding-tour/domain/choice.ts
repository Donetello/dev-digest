import { parsePackageJson, type PackageInfo } from './commands.js';
import { JS_TS, baseName, byPath, inTree, isSupporting, languageOf } from './tree.js';

/**
 * Which files the tour names (F-7 to F-10): entry points, score, critical paths, reading path.
 * Pure functions over paths and an already cleaned graph; no I/O.
 */

/** The import graph as the choice needs it; every path is a file of the tree (see `cleanGraph`). */
export interface ChoiceGraph {
  ranks: Map<string, number>;
  edges: { from: string; to: string }[];
  routes: Map<string, number>;
  /** Files with a function or a class. */
  declaring: Set<string>;
  /** Commits that changed a file. */
  touches: Map<string, number>;
}

export interface PathWithReason {
  path: string;
  why: string;
}

export const EMPTY_GRAPH: ChoiceGraph = {
  ranks: new Map(),
  edges: [],
  routes: new Map(),
  declaring: new Set(),
  touches: new Map(),
};

const MAX_ENTRY_POINTS = 2;
const MAX_CRITICAL = 5;
const MAX_ROUTE_FILES = 2;
const MAX_READING = 7;
const JS_EXTENSIONS = ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'] as const;
/** F-7, second step for JavaScript/TypeScript, in the order of the spec. */
const JS_ENTRY_NAMES = ['server', 'main', 'app', 'index', 'cli', 'app/layout', 'pages/_app'] as const;

/** F-7, other languages: the matchers of each language, in the order of the spec. */
const ENTRY_NAMES: Record<string, ((name: string) => boolean)[]> = {
  Python: ['__main__.py', 'main.py', 'app.py', 'manage.py', 'wsgi.py'].map((n) => (name: string) => name === n),
  Go: [(name) => name === 'main.go'],
  Java: [(name) => name === 'Main.java', (name) => name.endsWith('Application.java')],
  Kotlin: [(name) => name === 'Main.kt', (name) => name === 'Application.kt'],
  'C#': [(name) => name === 'Program.cs'],
  Ruby: ['config.ru', 'app.rb', 'main.rb'].map((n) => (name: string) => name === n),
  PHP: ['index.php', 'artisan'].map((n) => (name: string) => name === n),
  Rust: ['main.rs', 'lib.rs'].map((n) => (name: string) => name === n),
  Swift: [(name) => name === 'main.swift'],
  'C/C++': ['main.c', 'main.cc', 'main.cpp'].map((n) => (name: string) => name === n),
};

const depth = (path: string): number => path.split('/').length - 1;

/** Drops everything of the graph that is not a file of the tree (the index can be older than the clone). */
export function cleanGraph(
  tree: ReadonlySet<string>,
  graph: {
    ranks: Map<string, number>;
    edges: { from: string; to: string }[];
    routes: Map<string, number>;
    declaring: Set<string>;
    touches: Map<string, number>;
  },
): ChoiceGraph {
  const keep = <V>(m: Map<string, V>): Map<string, V> => new Map([...m].filter(([p]) => tree.has(p)));
  return {
    ranks: keep(graph.ranks),
    edges: graph.edges.filter((e) => tree.has(e.from) && tree.has(e.to)),
    routes: keep(graph.routes),
    declaring: new Set([...graph.declaring].filter((p) => tree.has(p))),
    touches: keep(graph.touches),
  };
}

/** Number of different files that import each file. */
export function importerCounts(edges: readonly { from: string; to: string }[]): Map<string, number> {
  const importers = new Map<string, Set<string>>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    const set = importers.get(e.to) ?? new Set<string>();
    set.add(e.from);
    importers.set(e.to, set);
  }
  return new Map([...importers].map(([to, set]) => [to, set.size]));
}

/** F-8: PageRank x (1 + hotness); hotness is the touches of the file over the largest touches of the tree, 0 to 1. */
export function scoresOf(graph: ChoiceGraph): Map<string, number> {
  let max = 0;
  for (const n of graph.touches.values()) if (n > max) max = n;
  const scores = new Map<string, number>();
  for (const [path, rank] of graph.ranks) {
    const hotness = max > 0 ? (graph.touches.get(path) ?? 0) / max : 0;
    scores.set(path, rank * (1 + hotness));
  }
  return scores;
}

/** The ranked non-supporting files, best score first, equal scores by path (EC-19). */
export function rankedByScore(graph: ChoiceGraph): string[] {
  const scores = scoresOf(graph);
  return [...scores.keys()]
    .filter((p) => !isSupporting(p))
    .sort((a, b) => (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || byPath(a, b));
}

/** `main`, `module` or a `bin` value as a file of the tree: as written, with an extension, or as `<value>/index.*` (A-13). */
function resolveFile(value: string, tree: ReadonlySet<string>): string | null {
  const v = value.replace(/^\.\//, '').replace(/\/+$/, '');
  if (v === '') return null;
  if (tree.has(v) && languageOf(v) === JS_TS) return v;
  for (const ext of JS_EXTENSIONS) if (tree.has(`${v}.${ext}`)) return `${v}.${ext}`;
  for (const ext of JS_EXTENSIONS) if (tree.has(`${v}/index.${ext}`)) return `${v}/index.${ext}`;
  return null;
}

/** The JavaScript/TypeScript files that a script of `package.json` names. */
function scriptFiles(script: string | undefined, tree: ReadonlySet<string>): string[] {
  if (!script) return [];
  const files: string[] = [];
  for (const token of script.split(/[\s;&|]+/)) {
    const t = token.replace(/^["']|["']$/g, '').replace(/^\.\//, '');
    if (t !== '' && tree.has(t) && languageOf(t) === JS_TS) files.push(t);
  }
  return files;
}

export interface EntryContext {
  /** Files of the tree. */
  paths: readonly string[];
  mainLanguage: string | null;
  /** Text of the root `package.json`, when there is one. */
  packageJson: string | undefined;
  /**
   * Files that a non-supporting file imports: JavaScript/TypeScript entry points of the second step must
   * not be among them. Null = no such condition (the simple rule).
   */
  importedBy: ReadonlySet<string> | null;
}

/** F-7: entry points, at most `limit`. Supporting files never are one. */
export function entryPoints(ctx: EntryContext, limit: number): string[] {
  const tree = new Set(ctx.paths);
  const usable = (p: string): boolean => tree.has(p) && inTree(p) && !isSupporting(p);
  const result: string[] = [];
  const add = (p: string): void => {
    if (!result.includes(p)) result.push(p);
  };

  if (ctx.mainLanguage === JS_TS) {
    const pkg: PackageInfo | null = ctx.packageJson !== undefined && tree.has('package.json') ? parsePackageJson(ctx.packageJson) : null;
    // Step 1: the files that package.json names. Fewest folders first, then the order named, then the path.
    const named: { path: string; order: number }[] = [];
    if (pkg) {
      const values: string[] = [];
      if (pkg.main !== null) values.push(pkg.main);
      if (pkg.module !== null) values.push(pkg.module);
      values.push(...pkg.bin);
      const resolved = values.map((v) => resolveFile(v, tree));
      if (pkg.main === null && tree.has('index.js')) resolved.unshift('index.js');
      resolved.push(...scriptFiles(pkg.scripts.start, tree), ...scriptFiles(pkg.scripts.dev, tree));
      resolved.forEach((p, order) => {
        if (p !== null && usable(p)) named.push({ path: p, order });
      });
    }
    named
      .sort((a, b) => depth(a.path) - depth(b.path) || a.order - b.order || byPath(a.path, b.path))
      .forEach((n) => add(n.path));
    // Step 2: files nobody imports, with a typical name.
    const typical: { path: string; order: number }[] = [];
    for (const path of ctx.paths) {
      if (!usable(path) || languageOf(path) !== JS_TS) continue;
      if (ctx.importedBy?.has(path)) continue;
      const stem = path.replace(/\.[^./]+$/, '');
      const order = JS_ENTRY_NAMES.findIndex((n) => (n.includes('/') ? stem === n || stem.endsWith(`/${n}`) : stem.split('/').pop() === n));
      if (order >= 0) typical.push({ path, order });
    }
    typical
      .sort((a, b) => depth(a.path) - depth(b.path) || a.order - b.order || byPath(a.path, b.path))
      .forEach((n) => add(n.path));
  } else if (ctx.mainLanguage !== null) {
    const matchers = ENTRY_NAMES[ctx.mainLanguage] ?? [];
    const found: { path: string; order: number }[] = [];
    for (const path of ctx.paths) {
      // a name without a known extension (config.ru, artisan) belongs to the language that names it
      const language = languageOf(path);
      if (!usable(path) || (language !== null && language !== ctx.mainLanguage)) continue;
      const name = baseName(path);
      const order = matchers.findIndex((m) => m(name));
      if (order >= 0) found.push({ path, order });
    }
    found.sort((a, b) => depth(a.path) - depth(b.path) || a.order - b.order || byPath(a.path, b.path)).forEach((n) => add(n.path));
  }
  return result.slice(0, limit);
}

/** Files that a non-supporting file imports. */
export function importedByNonSupporting(edges: readonly { from: string; to: string }[]): Set<string> {
  return new Set(edges.filter((e) => !isSupporting(e.from) && e.from !== e.to).map((e) => e.to));
}

/** Reason from facts: the first that applies (F-9). */
export function reasonOf(path: string, entries: ReadonlySet<string>, graph: ChoiceGraph, importers: ReadonlyMap<string, number>): string {
  if (entries.has(path)) return 'Entry point';
  const routes = graph.routes.get(path) ?? 0;
  if (routes > 0) return routes === 1 ? 'Declares 1 route' : `Declares ${routes} routes`;
  const n = importers.get(path) ?? 0;
  if (n === 0) return 'Not imported by other files';
  return n === 1 ? 'Imported by 1 file' : `Imported by ${n} files`;
}

export interface GraphChoice {
  critical: PathWithReason[];
  reading: PathWithReason[];
  /** Entry points of the import graph rule (for the reasons and the tasks). */
  entries: string[];
  /** Non-supporting ranked files by score (all of them). */
  scored: string[];
}

/** F-9 and F-10 over the import graph. */
export function chooseFromGraph(paths: readonly string[], mainLanguage: string | null, packageJson: string | undefined, graph: ChoiceGraph): GraphChoice {
  const importers = importerCounts(graph.edges);
  const entries = entryPoints({ paths, mainLanguage, packageJson, importedBy: importedByNonSupporting(graph.edges) }, MAX_ENTRY_POINTS);
  const entrySet = new Set(entries);
  const scored = rankedByScore(graph);
  const why = (p: string): PathWithReason => ({ path: p, why: reasonOf(p, entrySet, graph, importers) });

  const routeFiles = [...graph.routes]
    .filter(([p, n]) => n > 0 && !isSupporting(p) && !entrySet.has(p))
    .sort((a, b) => b[1] - a[1] || byPath(a[0], b[0]))
    .slice(0, MAX_ROUTE_FILES)
    .map(([p]) => p);
  const critical = [...entries, ...routeFiles];
  for (const p of scored) {
    if (critical.length >= MAX_CRITICAL) break;
    if (!critical.includes(p)) critical.push(p);
  }

  const reading = [...entries];
  for (const p of scored) {
    if (reading.length >= MAX_READING) break;
    if (!reading.includes(p)) reading.push(p);
  }
  return { critical: critical.slice(0, MAX_CRITICAL).map(why), reading: reading.slice(0, MAX_READING).map(why), entries, scored };
}

/** F-9 and F-10, simple rule: entry points without the condition about imports, and the README and the manifest. */
export function chooseSimple(
  paths: readonly string[],
  mainLanguage: string | null,
  packageJson: string | undefined,
  readme: string | null,
  manifest: string | null,
): { critical: PathWithReason[]; reading: PathWithReason[]; entries: string[] } {
  const entries = entryPoints({ paths, mainLanguage, packageJson, importedBy: null }, MAX_CRITICAL);
  const entry = (p: string): PathWithReason => ({ path: p, why: 'Entry point' });
  const reading: PathWithReason[] = [];
  if (readme) reading.push({ path: readme, why: 'What the project is' });
  if (manifest && manifest !== readme) reading.push({ path: manifest, why: 'Dependencies and scripts' });
  for (const p of entries.slice(0, MAX_ENTRY_POINTS)) if (!reading.some((r) => r.path === p)) reading.push(entry(p));
  return { critical: entries.map(entry), reading, entries };
}
