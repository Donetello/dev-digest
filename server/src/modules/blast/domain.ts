/**
 * blast domain — pure rules that turn the repo-intel facade's flat BlastResult
 * into the grouped "blast radius" map (symbol -> callers, endpoints, crons).
 * No I/O, no clock, no packages.
 */

/** Mirrors repo-intel's DegradedReason; the compiler checks the container still satisfies BlastDeps. */
export type BlastDegradedReason = 'flag_off' | 'index_failed' | 'index_partial' | 'repo_too_large' | 'no_data';
export type BlastReason = BlastDegradedReason | 'no_pr_files';

/** What the repo-intel facade returns (structurally = BlastResult). */
export interface BlastSource {
  changedSymbols: { file: string; name: string; kind: string }[];
  callers: { file: string; symbol: string; viaSymbol: string; line: number; rank: number }[];
  impactedEndpoints: string[];
  factsByFile?: Record<string, { endpoints: string[]; crons: string[] }>;
  degraded?: boolean;
  reason?: BlastDegradedReason;
}

export interface BlastCallerView {
  name: string;
  file: string;
  line: number;
}

export interface BlastGroup {
  symbol: string;
  callers: BlastCallerView[];
  endpoints: string[];
  crons: string[];
}

export interface BlastStats {
  symbols: number;
  callers: number;
  endpoints: number;
  crons: number;
}

export interface BlastView {
  changedSymbols: { name: string; file: string; kind: string }[];
  downstream: BlastGroup[];
  stats: BlastStats;
  summary: string;
  degraded: boolean;
  reason: BlastReason | null;
  indexedSha: string | null;
}

interface WorkingGroup {
  symbol: string;
  callers: (BlastCallerView & { rank: number })[];
  endpoints: string[];
  crons: string[];
  maxRank: number;
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One-line English summary; it is API data (like the Smart Diff DTO), not UI text. */
export function blastSummary(stats: BlastStats): string {
  if (stats.symbols === 0) return 'No symbols declared in the changed files';
  const symbols = plural(stats.symbols, 'changed symbol', 'changed symbols');
  if (stats.callers === 0) return `${symbols}, no downstream callers found`;
  return (
    `${symbols}, ${plural(stats.callers, 'caller', 'callers')}, ` +
    `${plural(stats.endpoints, 'endpoint', 'endpoints')}, ${plural(stats.crons, 'cron', 'crons')} affected`
  );
}

/** True when the data came from the stored index (full or partial), not from the ripgrep fallback. */
export function readsStoredIndex(source: Pick<BlastSource, 'degraded' | 'reason'>): boolean {
  return source.degraded !== true || source.reason === 'index_partial';
}

export function emptyBlastView(reason: 'no_pr_files'): BlastView {
  return {
    changedSymbols: [],
    downstream: [],
    stats: { symbols: 0, callers: 0, endpoints: 0, crons: 0 },
    summary: 'PR files are not stored yet',
    degraded: true,
    reason,
    indexedSha: null,
  };
}

/** Locale-independent ordering, so the map is the same on every machine. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function pushUnique(into: string[], values: readonly string[]): void {
  for (const v of values) if (!into.includes(v)) into.push(v);
}

export function buildBlastView(source: BlastSource, opts: { indexedSha: string | null }): BlastView {
  // Files where a symbol of that name is declared: a reference from there is the
  // declaration's own file, not a caller.
  const declFilesByName = new Map<string, Set<string>>();
  for (const s of source.changedSymbols) {
    const files = declFilesByName.get(s.name);
    if (files) files.add(s.file);
    else declFilesByName.set(s.name, new Set([s.file]));
  }

  const groups = new Map<string, WorkingGroup>();
  const seenLines = new Set<string>();
  for (const c of source.callers) {
    if (declFilesByName.get(c.viaSymbol)?.has(c.file)) continue;
    const lineKey = `${c.viaSymbol}|${c.file}:${c.line}`;
    if (seenLines.has(lineKey)) continue;
    seenLines.add(lineKey);

    let g = groups.get(c.viaSymbol);
    if (!g) {
      g = { symbol: c.viaSymbol, callers: [], endpoints: [], crons: [], maxRank: c.rank };
      groups.set(c.viaSymbol, g);
    }
    g.callers.push({ name: c.symbol, file: c.file, line: c.line, rank: c.rank });
    g.maxRank = Math.max(g.maxRank, c.rank);
    const facts = source.factsByFile?.[c.file];
    if (facts) {
      pushUnique(g.endpoints, facts.endpoints);
      pushUnique(g.crons, facts.crons);
    }
  }

  const ordered = [...groups.values()].sort(
    (a, b) =>
      b.maxRank - a.maxRank || b.callers.length - a.callers.length || cmp(a.symbol, b.symbol),
  );

  const downstream: BlastGroup[] = ordered.map((g) => ({
    symbol: g.symbol,
    callers: [...g.callers]
      .sort((a, b) => b.rank - a.rank || cmp(a.file, b.file) || a.line - b.line)
      .map(({ name, file, line }) => ({ name, file, line })),
    endpoints: g.endpoints,
    crons: g.crons,
  }));

  const endpoints = new Set<string>();
  const crons = new Set<string>();
  let callers = 0;
  for (const g of downstream) {
    callers += g.callers.length;
    for (const e of g.endpoints) endpoints.add(e);
    for (const c of g.crons) crons.add(c);
  }
  const stats: BlastStats = {
    symbols: new Set(source.changedSymbols.map((s) => s.name)).size,
    callers,
    endpoints: endpoints.size,
    crons: crons.size,
  };

  return {
    changedSymbols: source.changedSymbols.map(({ name, file, kind }) => ({ name, file, kind })),
    downstream,
    stats,
    summary: blastSummary(stats),
    degraded: source.degraded === true,
    reason: source.reason ?? null,
    indexedSha: opts.indexedSha,
  };
}
