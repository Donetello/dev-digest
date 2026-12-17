/**
 * Imports between the packages of a monorepo, resolved without `node_modules`.
 *
 * A clone is never installed, so `@scope/pkg` has no link to follow. The name is
 * matched to a `package.json` of the clone instead, and the entry that manifest
 * gives (usually a build output such as `./dist/index.js`) to its source file.
 *
 * Only indexed files are ever returned, so an unknown name, an entry that cannot
 * be traced to a source, or a name two packages share gives no edge, not a guess.
 */
import { posix } from 'node:path';
import { readContainedFile } from '../../platform/contained-read.js';
import { SUPPORTED_EXT } from '../../platform/source-scope.js';

interface WorkspacePackage {
  /** Repo-relative POSIX directory; '' for the repository root. */
  dir: string;
  manifest: Record<string, unknown>;
}

/** Build-output directories: `dist/cjs/a.js` is built from `src/a.ts` or `a.ts`. */
const OUTPUT_DIRS: ReadonlySet<string> = new Set([
  'dist',
  'build',
  'lib',
  'out',
  'esm',
  'cjs',
  'es',
  'types',
]);

/** Manifest fields that name the entry of a package without `exports`, best first. */
const ENTRY_FIELDS = ['source', 'module', 'main', 'types', 'typings'] as const;

const DEFAULT_ENTRIES = ['src/index', 'index'];

const SCRIPT_EXT = /(\.d)?\.[cm]?[jt]sx?$/i;

export class WorkspacePackages {
  private constructor(
    /** `null` marks a name that more than one package uses. */
    private readonly byName: ReadonlyMap<string, WorkspacePackage | null>,
    private readonly files: ReadonlySet<string>,
  ) {}

  /** Read the `package.json` of every directory that holds indexed files. */
  static async load(root: string, files: ReadonlySet<string>): Promise<WorkspacePackages> {
    const dirs = new Set<string>(['']);
    for (const file of files) {
      let dir = parentOf(file);
      while (!dirs.has(dir)) {
        dirs.add(dir);
        dir = parentOf(dir);
      }
    }

    const found = await Promise.all(
      [...dirs].map(async (dir) => ({ dir, manifest: await readManifest(root, dir) })),
    );
    const byName = new Map<string, WorkspacePackage | null>();
    for (const { dir, manifest } of found) {
      const name = manifest?.name;
      if (!manifest || typeof name !== 'string' || name === '') continue;
      byName.set(name, byName.has(name) ? null : { dir, manifest });
    }
    return new WorkspacePackages(byName, files);
  }

  /** The indexed source file behind `specifier`, or `null`. */
  resolve(specifier: string): string | null {
    const parts = specifier.split('/');
    const nameLength = specifier.startsWith('@') ? 2 : 1;
    const pkg = this.byName.get(parts.slice(0, nameLength).join('/'));
    if (!pkg) return null;

    const subpath = parts.slice(nameLength).join('/');
    for (const target of entryTargets(pkg.manifest, subpath)) {
      const file = this.sourceOf(pkg.dir, target);
      if (file) return file;
    }
    return null;
  }

  private sourceOf(dir: string, target: string): string | null {
    const path = posix.normalize(target);
    const exact = posix.join(dir, path);
    if (this.files.has(exact)) return exact;

    const stems = [path.replace(SCRIPT_EXT, '')];
    const segments = stems[0]!.split('/');
    while (segments.length > 1 && OUTPUT_DIRS.has(segments[0]!)) {
      segments.shift();
      const rest = segments.join('/');
      stems.push(`src/${rest}`, rest);
    }
    for (const stem of stems) {
      for (const base of [stem, `${stem}/index`]) {
        for (const ext of SUPPORTED_EXT) {
          const candidate = posix.join(dir, base + ext);
          if (this.files.has(candidate)) return candidate;
        }
      }
    }
    return null;
  }
}

function parentOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

async function readManifest(root: string, dir: string): Promise<Record<string, unknown> | null> {
  const text = await readContainedFile(root, posix.join(dir, 'package.json'));
  if (text === null) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null; // a broken manifest costs only its own package
  }
}

/** Package-relative paths that may stand behind `subpath` ('' = the entry), best first. */
function entryTargets(manifest: Record<string, unknown>, subpath: string): string[] {
  const { exports } = manifest;
  if (typeof exports === 'string' || isRecord(exports) || Array.isArray(exports)) {
    const targets = exportTargets(exports, subpath === '' ? '.' : `./${subpath}`);
    // As in Node: what the map does not export cannot be imported.
    if (targets.length === 0) return [];
    return subpath === '' ? [...targets, ...DEFAULT_ENTRIES] : targets;
  }
  if (subpath !== '') return [subpath];
  const named = ENTRY_FIELDS.map((field) => manifest[field]).filter(
    (value): value is string => typeof value === 'string' && value !== '',
  );
  return [...named, ...DEFAULT_ENTRIES];
}

function exportTargets(exports: unknown, key: string): string[] {
  const isSubpathMap = isRecord(exports) && Object.keys(exports).some((k) => k.startsWith('.'));
  if (!isSubpathMap) return key === '.' ? conditionTargets(exports) : [];
  if (Object.hasOwn(exports, key)) return conditionTargets(exports[key]);

  // `./parts/*`: the longest matching prefix wins.
  let best: { prefix: string; matched: string; value: unknown } | undefined;
  for (const [pattern, value] of Object.entries(exports)) {
    const star = pattern.indexOf('*');
    if (star < 0) continue;
    const prefix = pattern.slice(0, star);
    const suffix = pattern.slice(star + 1);
    if (key.length < prefix.length + suffix.length) continue;
    if (!key.startsWith(prefix) || !key.endsWith(suffix)) continue;
    if (best && best.prefix.length >= prefix.length) continue;
    best = { prefix, matched: key.slice(prefix.length, key.length - suffix.length), value };
  }
  if (!best) return [];
  const { matched, value } = best;
  return conditionTargets(value).map((target) => target.split('*').join(matched));
}

/** Every path under the conditions of one export; `source` names the source itself. */
function conditionTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(conditionTargets);
  if (!isRecord(value)) return [];
  const { source, ...others } = value;
  return [source, ...Object.values(others)].flatMap(conditionTargets);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
