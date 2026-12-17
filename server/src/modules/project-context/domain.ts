/**
 * project-context domain - which repository files are documents, how big they are in tokens,
 * who uses them, and how a run's documents are chosen and described. Pure: no I/O, no clock.
 * Paths are repository-relative and always use `/`.
 */

/** The folders at the repository root that hold documents, in display order. */
export const DOCUMENT_ROOTS = ['specs', 'docs', 'insights'] as const;
export type DocumentSource = (typeof DOCUMENT_ROOTS)[number];

/** A document larger than this many bytes is listed as `too_large` and cannot be attached. */
export const MAX_DOCUMENT_BYTES = 262_144;

export type DocumentState = 'ok' | 'too_large' | 'unreadable';

/** A committed file as the catalogue reads it (structurally the platform's `CommittedFile`). */
export interface RawDocument {
  path: string;
  state: DocumentState;
  content: string | null;
}

/** One listed document; `content` and `tokens` are set only for `ok`. */
export interface CatalogueEntry {
  path: string;
  source: DocumentSource;
  state: DocumentState;
  tokens: number | null;
  content: string | null;
}

/** Folder names are case-sensitive, `.md` is not; `specs/` itself and deeper folders count, `server/specs/` does not. */
export function isDocumentPath(path: string): boolean {
  if (!/\.md$/i.test(path)) return false;
  return DOCUMENT_ROOTS.some((root) => path.startsWith(`${root}/`) && path.length > root.length + 4);
}

/** Estimated size: characters divided by 4, rounded up. */
export function tokensOf(text: string): number {
  return Math.ceil(text.length / 4);
}

function sourceOf(path: string): DocumentSource {
  return DOCUMENT_ROOTS.find((root) => path.startsWith(`${root}/`))!;
}

/** Ascending by character code, not by locale. */
function byCode(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The document list: only document paths, ordered by folder and then by path. */
export function toCatalogue(files: readonly RawDocument[]): CatalogueEntry[] {
  return files
    .filter((f) => isDocumentPath(f.path))
    .map((f): CatalogueEntry => {
      const ok = f.state === 'ok' && f.content !== null;
      return {
        path: f.path,
        source: sourceOf(f.path),
        state: ok ? 'ok' : f.state === 'ok' ? 'unreadable' : f.state,
        tokens: ok ? tokensOf(f.content!) : null,
        content: ok ? f.content : null,
      };
    })
    .sort(
      (a, b) =>
        DOCUMENT_ROOTS.indexOf(a.source) - DOCUMENT_ROOTS.indexOf(b.source) || byCode(a.path, b.path),
    );
}

/** The agent's own paths, then those of its active skills in skill order; a path stays at its first place. */
export function mergePaths(own: readonly string[], bySkill: readonly (readonly string[])[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const path of [...own, ...bySkill.flat()]) {
    if (seen.has(path)) continue;
    seen.add(path);
    out.push(path);
  }
  return out;
}

/** How many different agents use each path (switched on or off; each agent once). */
export function countAgents(rows: readonly { agentId: string; path: string }[]): Map<string, number> {
  const agentsOf = new Map<string, Set<string>>();
  for (const { agentId, path } of rows) {
    let set = agentsOf.get(path);
    if (!set) agentsOf.set(path, (set = new Set()));
    set.add(agentId);
  }
  return new Map([...agentsOf].map(([path, agents]) => [path, agents.size]));
}

/**
 * The first path of `next` that was not in `current` and is not an `ok` document of the
 * catalogue, or null. A path that is already in the set may stay although it is gone.
 */
export function refusedPath(
  current: readonly string[],
  next: readonly string[],
  catalogue: readonly CatalogueEntry[],
): string | null {
  const have = new Set(current);
  const ok = new Set(catalogue.filter((c) => c.state === 'ok').map((c) => c.path));
  return next.find((p) => !have.has(p) && !ok.has(p)) ?? null;
}

export type SkipReason = 'missing' | 'too large' | 'unreadable' | 'empty' | 'repository not cloned';

/** The Live log line of a run's documents. */
export function runSummary(
  included: readonly { path: string; tokens: number }[],
  skipped: readonly { path: string; reason: SkipReason }[],
): string {
  if (included.length === 0 && skipped.length === 0) return 'Project context: none attached';
  const total = included.length + skipped.length;
  const loaded = included.length
    ? ` — ${included.map((d) => d.path).join(', ')} (≈${included.reduce((n, d) => n + d.tokens, 0)} tokens)`
    : '';
  const skippedPart = skipped.length ? `; skipped: ${skipped.map((s) => `${s.path} (${s.reason})`).join(', ')}` : '';
  return `Project context: ${included.length} of ${total} documents loaded${loaded}${skippedPart}`;
}
