import { describe, it, expect } from 'vitest';
import { RepoIntelService } from '../src/modules/repo-intel/service.js';
import { capCallersPerSymbol } from '../src/modules/repo-intel/domain.js';
import type { RepoBasics } from '../src/modules/repo-intel/repository.js';
import type { IndexState } from '../src/modules/repo-intel/types.js';

/**
 * Blast facade: the caller cap is per changed symbol, and the degradation
 * reasons are exact. No Postgres: the service's repository is replaced.
 */

function state(status: IndexState['status']): IndexState {
  return {
    repoId: 'r1',
    status,
    filesIndexed: 1,
    filesSkipped: 0,
    durationMs: 1,
    lastIndexedSha: 'abc',
    indexerVersion: 1,
    updatedAt: new Date(0),
  };
}

interface Fakes {
  flag: boolean;
  state?: IndexState | null;
  basics?: RepoBasics | null;
  symbols?: Array<{ path: string; name: string; kind: string }>;
  callers?: Array<{ fromPath: string; toSymbol: string; line: number; rank: number }>;
  facts?: Array<{ filePath: string; endpoints: string[]; crons: string[] }>;
}

function build(f: Fakes): RepoIntelService {
  const container = {
    config: { repoIntelEnabled: f.flag },
    db: {} as never,
    codeIndex: { symbols: async () => [], references: async () => [] } as never,
  } as never;
  const svc = new RepoIntelService(container);
  (svc as unknown as { repo: Record<string, unknown> }).repo = {
    getRepoBasics: async () => f.basics ?? null,
    tryGetIndexState: async () => f.state ?? null,
    getSymbolRows: async (_repoId: string, paths: string[]) =>
      (f.symbols ?? [])
        .filter((s) => paths.includes(s.path))
        .map((s) => ({ ...s, line: 1, endLine: 2, exported: true, signature: null })),
    getResolvedCallers: async () => f.callers ?? [],
    getFileFacts: async (_repoId: string, files: string[]) =>
      (f.facts ?? []).filter((x) => files.includes(x.filePath)),
  };
  return svc;
}

/** 25 callers of `a` (rank 25..1, distinct files) + 2 of `b` (rank 0.5). */
function manyCallers(): NonNullable<Fakes['callers']> {
  const rows: NonNullable<Fakes['callers']> = [];
  for (let i = 1; i <= 25; i++) rows.push({ fromPath: `src/c${i}.ts`, toSymbol: 'a', line: i, rank: i });
  rows.push({ fromPath: 'src/b1.ts', toSymbol: 'b', line: 1, rank: 0.5 });
  rows.push({ fromPath: 'src/b2.ts', toSymbol: 'b', line: 2, rank: 0.5 });
  return rows;
}

const SYMBOLS = [
  { path: 'src/lib.ts', name: 'a', kind: 'function' },
  { path: 'src/lib.ts', name: 'b', kind: 'function' },
];

describe('capCallersPerSymbol', () => {
  it('keeps the first `max` rows per viaSymbol and preserves order', () => {
    const rows = [
      ...Array.from({ length: 25 }, (_, i) => ({ viaSymbol: 'A', n: i })),
      ...Array.from({ length: 3 }, (_, i) => ({ viaSymbol: 'B', n: i })),
    ];
    const out = capCallersPerSymbol(rows, 20);
    expect(out.filter((r) => r.viaSymbol === 'A').map((r) => r.n)).toEqual(
      Array.from({ length: 20 }, (_, i) => i),
    );
    expect(out.filter((r) => r.viaSymbol === 'B')).toHaveLength(3);
    expect(out).toHaveLength(23);
  });

  it('max = 0 -> []', () => {
    expect(capCallersPerSymbol([{ viaSymbol: 'A' }], 0)).toEqual([]);
  });
});

describe('RepoIntelService.getBlastRadius', () => {
  it('full index: caps per symbol (20 highest-rank of a, both b), degraded false', async () => {
    const svc = build({ flag: true, state: state('full'), symbols: SYMBOLS, callers: manyCallers() });
    const r = await svc.getBlastRadius('r1', ['src/lib.ts']);
    const a = r.callers.filter((c) => c.viaSymbol === 'a');
    const b = r.callers.filter((c) => c.viaSymbol === 'b');
    expect(a).toHaveLength(20);
    expect(Math.min(...a.map((c) => c.rank))).toBe(6);
    expect(b).toHaveLength(2);
    expect(r.degraded).toBe(false);
    expect(r.reason).toBeUndefined();
  });

  it('partial index: same data, degraded with index_partial', async () => {
    const full = await build({ flag: true, state: state('full'), symbols: SYMBOLS, callers: manyCallers() })
      .getBlastRadius('r1', ['src/lib.ts']);
    const r = await build({ flag: true, state: state('partial'), symbols: SYMBOLS, callers: manyCallers() })
      .getBlastRadius('r1', ['src/lib.ts']);
    expect(r.callers).toEqual(full.callers);
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('index_partial');
  });

  it('flag off -> flag_off', async () => {
    const r = await build({ flag: false }).getBlastRadius('r1', ['src/lib.ts']);
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('flag_off');
  });

  it('failed index -> index_failed', async () => {
    const r = await build({ flag: true, state: state('failed'), basics: null }).getBlastRadius('r1', ['src/lib.ts']);
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('index_failed');
  });

  it('no index state -> no_data', async () => {
    const r = await build({ flag: true, state: null, basics: null }).getBlastRadius('r1', ['src/lib.ts']);
    expect(r.degraded).toBe(true);
    expect(r.reason).toBe('no_data');
  });

  it('factsByFile and impactedEndpoints cover only the callers that survive the cap', async () => {
    const facts = [
      { filePath: 'src/c25.ts', endpoints: ['GET /kept'], crons: [] },
      { filePath: 'src/c1.ts', endpoints: ['GET /dropped'], crons: ['0 * * * *'] },
    ];
    const r = await build({
      flag: true,
      state: state('full'),
      symbols: SYMBOLS,
      callers: manyCallers().sort((x, y) => y.rank - x.rank),
      facts,
    }).getBlastRadius('r1', ['src/lib.ts']);
    expect(Object.keys(r.factsByFile ?? {})).toEqual(['src/c25.ts']);
    expect(r.impactedEndpoints).toEqual(['GET /kept']);
  });
});
