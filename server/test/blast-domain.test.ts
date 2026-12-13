import { describe, it, expect } from 'vitest';
import {
  buildBlastView,
  emptyBlastView,
  readsStoredIndex,
  type BlastSource,
} from '../src/modules/blast/domain.js';

const sym = (name: string, file = 'src/lib.ts') => ({ name, file, kind: 'function' });
const caller = (viaSymbol: string, file: string, line: number, rank: number, symbol = 'fn') => ({
  file,
  symbol,
  viaSymbol,
  line,
  rank,
});

function source(over: Partial<BlastSource> = {}): BlastSource {
  return { changedSymbols: [], callers: [], impactedEndpoints: [], ...over };
}

const NO_SHA = { indexedSha: null };

describe('buildBlastView', () => {
  it('groups callers by viaSymbol', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a'), sym('b')],
        callers: [caller('a', 'x.ts', 1, 1), caller('b', 'y.ts', 2, 1), caller('a', 'z.ts', 3, 1)],
      }),
      NO_SHA,
    );
    expect(v.downstream.map((g) => [g.symbol, g.callers.length])).toEqual([
      ['a', 2],
      ['b', 1],
    ]);
    expect(v.downstream[0]!.callers[0]).toEqual({ name: 'fn', file: 'x.ts', line: 1 });
  });

  it('orders groups by max rank, then caller count, then name; callers by rank, file, line', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a'), sym('b'), sym('c'), sym('d')],
        callers: [
          caller('a', 'a1.ts', 1, 5),
          caller('b', 'b1.ts', 1, 9),
          caller('c', 'c1.ts', 1, 5),
          caller('c', 'c2.ts', 1, 1),
          caller('d', 'd1.ts', 1, 5),
          // group `a`: same rank, order by file then line
          caller('a', 'a0.ts', 9, 5),
          caller('a', 'a0.ts', 3, 5),
          caller('a', 'a9.ts', 1, 7),
        ],
      }),
      NO_SHA,
    );
    // b (rank 9) first; a (max 7) second; c (max 5, 2 callers) before d (max 5, 1 caller)
    expect(v.downstream.map((g) => g.symbol)).toEqual(['b', 'a', 'c', 'd']);
    expect(v.downstream[1]!.callers.map((c) => `${c.file}:${c.line}`)).toEqual([
      'a9.ts:1',
      'a0.ts:3',
      'a0.ts:9',
      'a1.ts:1',
    ]);
  });

  it('breaks full ties by symbol name', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('zeta'), sym('alpha')],
        callers: [caller('zeta', 'z.ts', 1, 1), caller('alpha', 'a.ts', 1, 1)],
      }),
      NO_SHA,
    );
    expect(v.downstream.map((g) => g.symbol)).toEqual(['alpha', 'zeta']);
  });

  it('drops callers in a declaration file, for every file that declares the name', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('dup', 'a.ts'), sym('dup', 'b.ts')],
        callers: [
          caller('dup', 'a.ts', 1, 1),
          caller('dup', 'b.ts', 2, 1),
          caller('dup', 'c.ts', 3, 1),
        ],
      }),
      NO_SHA,
    );
    expect(v.downstream).toHaveLength(1);
    expect(v.downstream[0]!.callers.map((c) => c.file)).toEqual(['c.ts']);
  });

  it('removes duplicate file:line callers in a group', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a')],
        callers: [caller('a', 'x.ts', 4, 1, 'one'), caller('a', 'x.ts', 4, 1, 'two')],
      }),
      NO_SHA,
    );
    expect(v.downstream[0]!.callers).toHaveLength(1);
  });

  it('attributes endpoints and crons only to groups whose callers live in that file; no duplicates', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a'), sym('b')],
        callers: [
          caller('a', 'api.ts', 1, 2),
          caller('a', 'api.ts', 8, 2),
          caller('a', 'api2.ts', 1, 2),
          caller('b', 'job.ts', 1, 1),
        ],
        factsByFile: {
          'api.ts': { endpoints: ['GET /items'], crons: [] },
          'api2.ts': { endpoints: ['GET /items', 'POST /items'], crons: [] },
          'job.ts': { endpoints: [], crons: ['0 * * * *'] },
        },
      }),
      NO_SHA,
    );
    const a = v.downstream.find((g) => g.symbol === 'a')!;
    const b = v.downstream.find((g) => g.symbol === 'b')!;
    expect(a.endpoints).toEqual(['GET /items', 'POST /items']);
    expect(a.crons).toEqual([]);
    expect(b.endpoints).toEqual([]);
    expect(b.crons).toEqual(['0 * * * *']);
  });

  it('fallback (no factsByFile): groups have no endpoints/crons and the flat list is not counted', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a')],
        callers: [caller('a', 'x.ts', 1, 0)],
        impactedEndpoints: ['GET /x'],
        degraded: true,
        reason: 'no_data',
      }),
      NO_SHA,
    );
    expect(v.downstream[0]!.endpoints).toEqual([]);
    expect(v.downstream[0]!.crons).toEqual([]);
    expect(v.stats.endpoints).toBe(0);
  });

  it('keeps a symbol without callers in changedSymbols but not in downstream', () => {
    const v = buildBlastView(
      source({ changedSymbols: [sym('a'), sym('lonely')], callers: [caller('a', 'x.ts', 1, 1)] }),
      NO_SHA,
    );
    expect(v.changedSymbols.map((s) => s.name)).toEqual(['a', 'lonely']);
    expect(v.downstream.map((g) => g.symbol)).toEqual(['a']);
  });

  it('computes stats and summary: with callers', () => {
    const v = buildBlastView(
      source({
        changedSymbols: [sym('a'), sym('b')],
        callers: [caller('a', 'x.ts', 1, 1), caller('a', 'y.ts', 1, 1), caller('b', 'z.ts', 1, 1)],
        factsByFile: {
          'x.ts': { endpoints: ['GET /1', 'GET /2'], crons: [] },
          'y.ts': { endpoints: ['GET /1'], crons: [] },
          'z.ts': { endpoints: ['GET /3'], crons: ['0 0 * * *'] },
        },
      }),
      NO_SHA,
    );
    expect(v.stats).toEqual({ symbols: 2, callers: 3, endpoints: 3, crons: 1 });
    expect(v.summary).toBe('2 changed symbols, 3 callers, 3 endpoints, 1 cron affected');
  });

  it('summary: zero callers, zero symbols, singular forms', () => {
    expect(
      buildBlastView(source({ changedSymbols: [sym('a'), sym('b'), sym('c')] }), NO_SHA).summary,
    ).toBe('3 changed symbols, no downstream callers found');
    expect(buildBlastView(source(), NO_SHA).summary).toBe('No symbols declared in the changed files');
    const one = buildBlastView(
      source({
        changedSymbols: [sym('a')],
        callers: [caller('a', 'x.ts', 1, 1)],
        factsByFile: { 'x.ts': { endpoints: ['GET /1'], crons: ['* * * * *'] } },
      }),
      NO_SHA,
    );
    expect(one.summary).toBe('1 changed symbol, 1 caller, 1 endpoint, 1 cron affected');
  });

  it('carries degraded, reason and indexedSha', () => {
    const v = buildBlastView(source({ degraded: true, reason: 'index_partial' }), { indexedSha: 'abc' });
    expect(v.degraded).toBe(true);
    expect(v.reason).toBe('index_partial');
    expect(v.indexedSha).toBe('abc');
    const ok = buildBlastView(source(), NO_SHA);
    expect(ok.degraded).toBe(false);
    expect(ok.reason).toBeNull();
  });
});

describe('emptyBlastView', () => {
  it('no_pr_files is a degraded empty map', () => {
    const v = emptyBlastView('no_pr_files');
    expect(v.degraded).toBe(true);
    expect(v.reason).toBe('no_pr_files');
    expect(v.downstream).toEqual([]);
    expect(v.changedSymbols).toEqual([]);
    expect(v.stats).toEqual({ symbols: 0, callers: 0, endpoints: 0, crons: 0 });
    expect(v.summary).toBe('PR files are not stored yet');
    expect(v.indexedSha).toBeNull();
  });
});

describe('readsStoredIndex', () => {
  it('full and partial index read the stored index; fallbacks do not', () => {
    expect(readsStoredIndex({ degraded: false })).toBe(true);
    expect(readsStoredIndex({ degraded: true, reason: 'index_partial' })).toBe(true);
    expect(readsStoredIndex({ degraded: true, reason: 'no_data' })).toBe(false);
    expect(readsStoredIndex({ degraded: true, reason: 'flag_off' })).toBe(false);
    expect(readsStoredIndex({ degraded: true, reason: 'index_failed' })).toBe(false);
  });
});
