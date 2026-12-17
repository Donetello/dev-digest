import { ENV_EXAMPLE_FILES, rootReadme } from './commands.js';
import { JS_TS, baseName, inTree, languageOf } from './tree.js';

/** F-12: the first tasks, from signals in the code. Pure; no I/O. */

export interface FirstTask {
  title: string;
  path: string;
  line: number | null;
  /** The TODO line, cut to 120 characters; null for the other kinds. */
  comment: string | null;
}

const MAX_TASKS = 3;
const MAX_COMMENT = 120;
const SIGNAL = /\b(TODO|FIXME)\b/;
const TEST_FOLDERS = new Set(['test', 'tests', '__tests__', 'spec', 'specs', 'e2e']);
const TRIPLE_QUOTE_LANGUAGES = new Set(['Python', 'Java', 'Kotlin', 'Swift', 'C#']);

/** At most `max` characters, never cutting inside a surrogate pair. */
function cut(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

/**
 * The first `TODO` or `FIXME` in a comment line (A-4). A comment line starts, after spaces, with the
 * comment sign of its language (`#` for Python, Ruby, PHP; `//` or `/*` for all except Python and Ruby)
 * or lies inside an open block comment. Lines inside template literals and triple-quoted strings do not
 * count. One pass: only what spans lines is carried; a quoted string ends at the end of its line.
 */
export function findTodo(text: string, language: string | null): { line: number; word: 'TODO' | 'FIXME'; text: string } | null {
  const hash = language === 'Python' || language === 'Ruby' || language === 'PHP';
  const slash = language !== 'Python' && language !== 'Ruby';
  const backtick = language === JS_TS || language === 'Go';
  const triple = language !== null && TRIPLE_QUOTE_LANGUAGES.has(language);
  let inBlock = false;
  let inTemplate = false;
  let tripleQuote: string | null = null;

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trimStart();
    let isComment = inBlock;
    if (!inBlock && !inTemplate && tripleQuote === null) {
      isComment = (hash && trimmed.startsWith('#') && !trimmed.startsWith('#[')) || (slash && (trimmed.startsWith('//') || trimmed.startsWith('/*')));
    }
    if (isComment) {
      const m = SIGNAL.exec(line);
      if (m) return { line: i + 1, word: m[1] as 'TODO' | 'FIXME', text: cut(trimmed.trimEnd(), MAX_COMMENT) };
    }

    let j = 0;
    scan: while (j < line.length) {
      if (inBlock) {
        const end = line.indexOf('*/', j);
        if (end < 0) break;
        inBlock = false;
        j = end + 2;
        continue;
      }
      if (tripleQuote !== null) {
        const end = line.indexOf(tripleQuote, j);
        if (end < 0) break;
        tripleQuote = null;
        j = end + 3;
        continue;
      }
      if (inTemplate) {
        let k = j;
        while (k < line.length && line[k] !== '`') k += line[k] === '\\' ? 2 : 1;
        if (k >= line.length) break;
        inTemplate = false;
        j = k + 1;
        continue;
      }
      const c = line[j]!;
      if (triple && (line.startsWith('"""', j) || line.startsWith("'''", j))) {
        tripleQuote = line.slice(j, j + 3);
        j += 3;
        continue;
      }
      if (c === '"' || c === "'") {
        let k = j + 1;
        while (k < line.length && line[k] !== c) k += line[k] === '\\' ? 2 : 1;
        j = k + 1;
        continue;
      }
      if (backtick && c === '`') {
        inTemplate = true;
        j += 1;
        continue;
      }
      if (slash && c === '/' && line[j + 1] === '/') break scan;
      if (slash && c === '/' && line[j + 1] === '*') {
        inBlock = true;
        j += 2;
        continue;
      }
      if (hash && c === '#') break scan;
      j += 1;
    }
  }
  return null;
}

/** A name without extension and without the marks of a test (A-11): `.test`, `.spec`, `_test`, `test_`, `Test`, `Tests`. */
function testStem(name: string): string {
  let stem = name.replace(/\.[^./]+$/, '');
  stem = stem.replace(/(\.test|\.spec|_test|Tests|Test)$/, '').replace(/^test_/, '');
  return stem;
}

function isTestFile(path: string): boolean {
  const parts = path.split('/');
  const name = parts.pop()!;
  return parts.some((f) => TEST_FOLDERS.has(f)) || testStem(name) !== name.replace(/\.[^./]+$/, '');
}

/** Files of `candidates` that declare something and have no test file of the same base name anywhere in the tree. */
export function untestedFiles(tree: readonly string[], candidates: readonly string[], declaring: ReadonlySet<string> | null): string[] {
  const tested = new Set<string>();
  for (const path of tree) if (isTestFile(path)) tested.add(testStem(baseName(path)));
  return candidates.filter(
    (p) => !isTestFile(p) && (declaring === null || declaring.has(p)) && !tested.has(baseName(p).replace(/\.[^./]+$/, '')),
  );
}

/** Kind 2: the first TODO or FIXME of each file, in the order of `order`; at most one per file. */
export function commentTasks(order: readonly string[], texts: ReadonlyMap<string, string>): FirstTask[] {
  const tasks: FirstTask[] = [];
  for (const path of order) {
    const text = texts.get(path);
    if (text === undefined) continue;
    const found = findTodo(text, languageOf(path));
    if (found) tasks.push({ title: `Resolve the ${found.word} in ${baseName(path)}`, path, line: found.line, comment: found.text });
  }
  return tasks;
}

/** Kind 3: a missing README, a missing example environment file while `.gitignore` names `.env`. */
export function missingFileTasks(paths: readonly string[], rootFiles: ReadonlyMap<string, string>): FirstTask[] {
  const tasks: FirstTask[] = [];
  if (rootReadme(paths) === null) tasks.push({ title: 'Write a README', path: 'README.md', line: null, comment: null });
  const roots = new Set(paths.filter((p) => !p.includes('/') && inTree(p)));
  const hasExample = ENV_EXAMPLE_FILES.some((f) => roots.has(f));
  const ignored = (rootFiles.get('.gitignore') ?? '').split(/\r?\n/).some((l) => l.trim().startsWith('.env'));
  if (!hasExample && ignored) tasks.push({ title: 'Describe the environment variables', path: '.env.example', line: null, comment: null });
  return tasks;
}

/** One of each kind in the order 1, 2, 3; then more of kind 1, then more of kind 2; at most 3. */
export function selectTasks(untested: readonly FirstTask[], comments: readonly FirstTask[], missing: readonly FirstTask[]): FirstTask[] {
  const chosen: FirstTask[] = [];
  for (const first of [untested[0], comments[0], missing[0]]) if (first) chosen.push(first);
  for (const more of [...untested.slice(1), ...comments.slice(1)]) {
    if (chosen.length >= MAX_TASKS) break;
    chosen.push(more);
  }
  return chosen.slice(0, MAX_TASKS);
}

export function untestedTasks(files: readonly string[]): FirstTask[] {
  return files.map((p) => ({ title: `Add tests for ${baseName(p)}`, path: p, line: null, comment: null }));
}
