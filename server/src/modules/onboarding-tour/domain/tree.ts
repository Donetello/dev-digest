/**
 * The file tree of a clone (F-1 to F-4). Pure functions over `/`-separated paths; no I/O.
 */

export const JS_TS = 'JavaScript/TypeScript';

/** Known languages in the order of F-3: on a tie the earlier one wins. */
const LANGUAGES: readonly { name: string; extensions: readonly string[] }[] = [
  { name: JS_TS, extensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'] },
  { name: 'Python', extensions: ['py'] },
  { name: 'Go', extensions: ['go'] },
  { name: 'Java', extensions: ['java'] },
  { name: 'Kotlin', extensions: ['kt'] },
  { name: 'C#', extensions: ['cs'] },
  { name: 'Ruby', extensions: ['rb'] },
  { name: 'PHP', extensions: ['php'] },
  { name: 'Rust', extensions: ['rs'] },
  { name: 'Swift', extensions: ['swift'] },
  { name: 'C/C++', extensions: ['c', 'cc', 'cpp', 'h', 'hpp'] },
];

/** The known languages in the order of F-3. */
export const LANGUAGE_ORDER: readonly string[] = LANGUAGES.map((l) => l.name);

const EXTENSION_TO_LANGUAGE = new Map<string, string>(
  LANGUAGES.flatMap((l) => l.extensions.map((e) => [e, l.name] as const)),
);

/** F-1: folders that are not part of the tree, at any depth. */
const EXCLUDED_FOLDERS = new Set(['node_modules', 'dist', 'build', 'coverage', '.next', 'out', 'vendor', '.git']);

/** F-2: folders whose files are supporting files, at any depth. */
const SUPPORTING_FOLDERS = new Set([
  'test',
  'tests',
  '__tests__',
  '__mocks__',
  '__fixtures__',
  'fixtures',
  'e2e',
  'spec',
  'specs',
  'example',
  'examples',
  'benchmark',
  'benchmarks',
  'docs',
  'migrations',
  'generated',
]);

const SUPPORTING_NAME_PARTS = ['.test.', '.spec.', '.config.', '.stories.'] as const;

/** The folders of a path, without its file name. */
function folderOf(path: string): string[] {
  const parts = path.split('/');
  parts.pop();
  return parts;
}

export function baseName(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? path : path.slice(i + 1);
}

/** Code-unit order: the same on every machine, whatever its locale. */
export function byPath(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** F-1: the path is not inside one of the excluded folders. */
export function inTree(path: string): boolean {
  return !folderOf(path).some((f) => EXCLUDED_FOLDERS.has(f));
}

/** F-2: tests, fixtures, docs, generated code, configuration. */
export function isSupporting(path: string): boolean {
  if (folderOf(path).some((f) => SUPPORTING_FOLDERS.has(f))) return true;
  const name = baseName(path);
  if (SUPPORTING_NAME_PARTS.some((part) => name.includes(part))) return true;
  if (name.endsWith('.d.ts') || name.includes('.d.ts.')) return true;
  return name.startsWith('test_') || /_test\./.test(name);
}

/** The known language of a file, by its extension; null for any other file. */
export function languageOf(path: string): string | null {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return null;
  return EXTENSION_TO_LANGUAGE.get(name.slice(dot + 1).toLowerCase()) ?? null;
}

/** Files per known language, supporting files not counted (F-3). */
export function languageCounts(paths: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const path of paths) {
    if (!inTree(path) || isSupporting(path)) continue;
    const lang = languageOf(path);
    if (lang) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  }
  return counts;
}

/** F-3: the language with the most files; on a tie the earlier one in the list; null without a known file. */
export function mainLanguage(paths: readonly string[]): string | null {
  const counts = languageCounts(paths);
  let best: string | null = null;
  let bestCount = 0;
  for (const name of LANGUAGE_ORDER) {
    const n = counts.get(name) ?? 0;
    if (n > bestCount) {
      best = name;
      bestCount = n;
    }
  }
  return best;
}

/** F-4: all JavaScript/TypeScript files of the tree, and how many of them have a rank in the index. */
export function coverage(paths: readonly string[], rankedPaths: Iterable<string>): { indexed: number; total: number } {
  const ranked = new Set(rankedPaths);
  let indexed = 0;
  let total = 0;
  for (const path of paths) {
    if (!inTree(path) || languageOf(path) !== JS_TS) continue;
    total += 1;
    if (ranked.has(path)) indexed += 1;
  }
  return { indexed, total };
}
