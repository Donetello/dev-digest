/**
 * repo-intel pipeline — from a call to the file that declares the symbol, when
 * the import leads to a file that only passes it on (`export … from './x'`).
 *
 * Works on names the file really imports, so a method or a local function that
 * shares a name with some export never becomes a caller. Whatever is not certain
 * (an unknown package, two declarations, a renamed symbol) gives no result.
 */
import PQueue from 'p-queue';
import { readContainedFile } from '../../../platform/contained-read.js';
import type {
  CodeParser,
  FileEdge,
  ModuleExport,
  ParsedModule,
} from '../../../platform/ports.js';
import type { ResolvedCallRow } from '../types.js';

/** What a name stands for: a declaration in a file, or a whole file (`* as ns`). */
type Target = { file: string; local: string } | { file: string; namespace: true };

const READ_CONCURRENCY = 16;

type ReExport = Extract<ModuleExport, { source: string }>;

/**
 * Every call in `modules` that leads to a symbol declared in another file.
 * `toSymbol` is the name at the call, as in `references.to_symbol`.
 */
export function resolveCalls(
  modules: ReadonlyMap<string, ParsedModule>,
  edges: readonly FileEdge[],
): ResolvedCallRow[] {
  const lookup = new ExportLookup(modules, edges);
  // `references` has one row per name and line, whatever stands before the name.
  const rows = new Map<string, ResolvedCallRow | null>();
  for (const [fromPath, module] of modules) {
    for (const { path, line } of module.calls) {
      const target = lookup.ofCall(fromPath, path);
      const toSymbol = path.at(-1)!;
      if (!target || 'namespace' in target) continue;
      if (target.file === fromPath || target.local !== toSymbol) continue;
      const key = JSON.stringify([fromPath, toSymbol, line]);
      const known = rows.get(key);
      const row = { fromPath, toSymbol, line, declFile: target.file };
      rows.set(key, known === undefined || known?.declFile === target.file ? row : null);
    }
  }
  return [...rows.values()].filter((row) => row !== null);
}

/**
 * Read the files that `edges` connect, for a run that did not parse them all.
 * One that cannot be read or parsed is skipped, as are the rest after an abort.
 */
export async function readModules(
  clonePath: string,
  edges: readonly FileEdge[],
  parser: CodeParser,
  signal?: AbortSignal,
): Promise<Map<string, ParsedModule>> {
  const modules = new Map<string, ParsedModule>();
  const queue = new PQueue({ concurrency: READ_CONCURRENCY });
  for (const file of new Set(edges.flatMap((e) => [e.from, e.to]))) {
    void queue.add(async () => {
      if (signal?.aborted || !parser.supports(file)) return;
      try {
        const source = await readContainedFile(clonePath, file);
        if (source !== null) modules.set(file, parser.parseModule(file, source));
      } catch {
        // Costs only the callers that go through this file.
      }
    });
  }
  await queue.onIdle();
  return modules;
}

class ExportLookup {
  /** importer → import string → file. */
  private readonly links = new Map<string, Map<string, string>>();
  private readonly cache = new Map<string, Target | null>();

  constructor(
    private readonly modules: ReadonlyMap<string, ParsedModule>,
    edges: readonly FileEdge[],
  ) {
    for (const { from, to, specifiers } of edges) {
      const ofFile = this.links.get(from) ?? new Map<string, string>();
      for (const specifier of specifiers) ofFile.set(specifier, to);
      this.links.set(from, ofFile);
    }
  }

  /** `ns.sub.go()`: the first name is an import, every next one an export of the last. */
  ofCall(file: string, [first, ...rest]: readonly string[]): Target | null {
    let target = this.only(this.imported(file, first!));
    for (const name of rest) {
      if (!target || !('namespace' in target)) return null;
      target = this.exported(target.file, name);
    }
    return target;
  }

  private imported(file: string, local: string): Target[] {
    const binding = this.modules.get(file)?.imports.find((i) => i.local === local);
    if (!binding) return [];
    const from = this.links.get(file)?.get(binding.source);
    if (from === undefined) return [];
    if (binding.imported === '*') return [{ file: from, namespace: true }];
    const target = this.exported(from, binding.imported);
    return target ? [target] : [];
  }

  private exported(file: string, name: string): Target | null {
    const key = JSON.stringify([file, name]);
    let target = this.cache.get(key);
    if (target === undefined) {
      target = this.only(this.walk(file, name));
      this.cache.set(key, target);
    }
    return target;
  }

  /**
   * All the places `name` of `file` can come from. A queue with a `seen` set:
   * a cycle ends, and a file reached by two ways is looked at once.
   */
  private walk(file: string, name: string): Target[] {
    const found: Target[] = [];
    const queue: Array<{ file: string; name: string }> = [{ file, name }];
    const seen = new Set<string>();
    const follow = (at: string, { imported, source }: Omit<ReExport, 'name'>, wanted = imported) => {
      const to = this.links.get(at)?.get(source);
      if (to === undefined) return;
      if (wanted === '*') found.push({ file: to, namespace: true });
      else queue.push({ file: to, name: wanted });
    };

    for (let next = queue.shift(); next; next = queue.shift()) {
      const at = next;
      const key = JSON.stringify([at.file, at.name]);
      const module = this.modules.get(at.file);
      if (!module || seen.has(key)) continue;
      seen.add(key);

      // A name the file exports itself hides the same name behind `export *`.
      const own = module.exports.filter((e) => e.name === at.name);
      for (const e of own) {
        if ('source' in e) {
          follow(at.file, e);
          continue;
        }
        const binding = module.imports.find((i) => i.local === e.local);
        if (binding) follow(at.file, binding);
        else found.push({ file: at.file, local: e.local });
      }
      if (own.length > 0 || at.name === 'default') continue;
      for (const e of module.exports) {
        if (e.name === '*' && 'source' in e) follow(at.file, e, at.name);
      }
    }
    return found;
  }

  /** The target when all of them are the same one. */
  private only(targets: readonly Target[]): Target | null {
    const different = new Map(targets.map((t) => [JSON.stringify(t), t]));
    return different.size === 1 ? targets[0]! : null;
  }
}
