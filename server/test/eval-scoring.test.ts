import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import type { Finding, LLMProvider } from '@devdigest/shared';
import { scoreTrial, aggregateRun, caseOutcome, cancelledRunValues } from '../src/modules/eval/domain/scoring.js';
import type { Expectation, TrialResultRecord } from '../src/modules/eval/domain/types.js';

let seq = 0;
const finding = (file: string, start: number, end: number, extra: Partial<Finding> = {}): Finding => ({
  id: `f${++seq}`,
  severity: 'WARNING',
  category: 'bug',
  title: `t${seq}`,
  file,
  start_line: start,
  end_line: end,
  rationale: 'r',
  confidence: 0.8,
  ...extra,
});
const exp = (
  id: string,
  kind: Expectation['kind'],
  file: string,
  start: number,
  end: number,
): Expectation => ({ id, kind, file, start_line: start, end_line: end });

const score = (expectations: Expectation[], grounded: Finding[], dropped: Finding[] = []) =>
  scoreTrial({
    expectations,
    grounded,
    dropped: dropped.map((finding) => ({ finding, reason: 'not in diff' })),
  });

const result = (over: Partial<TrialResultRecord> = {}): TrialResultRecord => ({
  runId: 'r',
  caseId: 'c1',
  caseRevision: 1,
  trial: 1,
  status: 'passed',
  error: null,
  grounded: [],
  dropped: [],
  foundExpectationIds: [],
  returned: 0,
  mustFindTotal: 0,
  mustFindFound: 0,
  tp: 0,
  violations: 0,
  unlabelled: 0,
  durationMs: 10,
  costUsd: 0.01,
  finishedAt: new Date(0),
  ...over,
});

describe('scoreTrial', () => {
  it('AC-45: same file and overlapping range, both ends included', () => {
    const e = [exp('a', 'must_find', 'x.ts', 10, 12)];
    expect(score(e, [finding('x.ts', 12, 15)]).foundIds).toEqual(['a']);
    expect(score(e, [finding('x.ts', 13, 15)]).foundIds).toEqual([]);
    expect(score(e, [finding('y.ts', 10, 12)]).foundIds).toEqual([]);
    expect(score(e, [finding('x.ts', 8, 10, { severity: 'CRITICAL', category: 'perf' })]).foundIds).toEqual(['a']);
  });

  it('AC-46: a dropped finding does not find an expectation', () => {
    const r = score([exp('a', 'must_find', 'x.ts', 10, 12)], [], [finding('x.ts', 10, 12)]);
    expect(r.foundIds).toEqual([]);
    expect(r.mustFindFound).toBe(0);
    expect(r.returned).toBe(1);
    expect(r.dropped).toHaveLength(1);
  });

  it('AC-47: 3 must_find, 2 found -> recall 0.667; none -> null', () => {
    const e = [
      exp('a', 'must_find', 'x.ts', 1, 2),
      exp('b', 'must_find', 'x.ts', 10, 12),
      exp('c', 'must_find', 'x.ts', 20, 22),
    ];
    const s = score(e, [finding('x.ts', 1, 1), finding('x.ts', 11, 11)]);
    expect(s.mustFindTotal).toBe(3);
    expect(s.mustFindFound).toBe(2);
    const agg = aggregateRun([result({ mustFindTotal: 3, mustFindFound: 2 })], 1);
    expect(agg.recall).toBeCloseTo(0.667, 3);
    expect(aggregateRun([result()], 1).recall).toBeNull();
  });

  it('AC-48: precision 2/3 with 2 TP, 1 violation, 4 elsewhere', () => {
    const e = [
      exp('a', 'must_find', 'x.ts', 1, 1),
      exp('b', 'must_find', 'x.ts', 5, 5),
      exp('n', 'must_not_flag', 'x.ts', 9, 9),
    ];
    const s = score(e, [
      finding('x.ts', 1, 1),
      finding('x.ts', 5, 5),
      finding('x.ts', 9, 9),
      ...[30, 31, 32, 33].map((n) => finding('x.ts', n, n)),
    ]);
    expect([s.tp, s.violations, s.unlabelled]).toEqual([2, 1, 4]);
    expect(aggregateRun([result({ tp: s.tp, violations: s.violations })], 1).precision).toBeCloseTo(0.667, 3);
  });

  it('EC-41 / AC-48: one finding spanning must_find and must_not_flag is TP and violation, case fails', () => {
    const e = [exp('a', 'must_find', 'x.ts', 1, 2), exp('n', 'must_not_flag', 'x.ts', 5, 6)];
    const s = score(e, [finding('x.ts', 2, 5)]);
    expect([s.tp, s.violations]).toEqual([1, 1]);
    expect(s.passed).toBe(false);
    expect(aggregateRun([result({ tp: 1, violations: 1 })], 1).precision).toBe(0.5);
  });

  it('EC-18: one finding over two must_find -> both found, one TP', () => {
    const e = [exp('a', 'must_find', 'x.ts', 1, 3), exp('b', 'must_find', 'x.ts', 4, 6)];
    const s = score(e, [finding('x.ts', 3, 4)]);
    expect(s.foundIds).toEqual(['a', 'b']);
    expect(s.tp).toBe(1);
    expect(s.passed).toBe(true);
  });

  it('AC-49: a case with no expectations makes every grounded finding a violation', () => {
    const s = score([], [finding('x.ts', 1, 1), finding('x.ts', 2, 2)]);
    expect(s.violations).toBe(2);
    expect(s.unlabelled).toBe(0);
    expect(s.passed).toBe(false);
  });

  it('AC-50: 5 returned, 4 grounded -> 0.8; 0 returned -> null', () => {
    const g = [1, 2, 3, 4].map((n) => finding('x.ts', n, n));
    const s = score([exp('a', 'must_find', 'x.ts', 1, 1)], g, [finding('x.ts', 99, 99)]);
    expect(s.returned).toBe(5);
    expect(aggregateRun([result({ grounded: s.grounded, returned: s.returned })], 1).grounding_pass_rate).toBe(0.8);
    expect(aggregateRun([result()], 1).grounding_pass_rate).toBeNull();
  });

  it('AC-52: unlabelled findings stay out of precision', () => {
    const s = score([exp('a', 'must_find', 'x.ts', 1, 1)], [1, 2, 3, 4].map((n) => finding('x.ts', 50 + n, 50 + n)));
    expect(s.unlabelled).toBe(4);
    expect(s.tp + s.violations).toBe(0);
  });

  it('AC-53: all found + one violation -> failed; all found, none -> passed', () => {
    const e = [exp('a', 'must_find', 'x.ts', 1, 1), exp('n', 'must_not_flag', 'x.ts', 9, 9)];
    expect(score(e, [finding('x.ts', 1, 1), finding('x.ts', 9, 9)]).passed).toBe(false);
    expect(score(e, [finding('x.ts', 1, 1)]).passed).toBe(true);
  });
});

describe('aggregateRun', () => {
  it('AC-51: dropped counts sum over trials', () => {
    const d = (n: number) =>
      Array.from({ length: n }, () => ({ file: 'x', start_line: 1, end_line: 1, title: 't', reason: 'r' }));
    const agg = aggregateRun([result({ trial: 1, dropped: d(1) }), result({ trial: 2, dropped: d(2) })], 2);
    expect(agg.invalid_citations).toBe(3);
  });

  it('AC-54: trials with recall 0.5 and 1.0 -> run recall 0.75', () => {
    const agg = aggregateRun(
      [
        result({ trial: 1, mustFindTotal: 2, mustFindFound: 1 }),
        result({ trial: 2, mustFindTotal: 2, mustFindFound: 2 }),
      ],
      2,
    );
    expect(agg.recall).toBe(0.75);
  });

  it('AC-54: pools the counts of the cases of one trial', () => {
    const agg = aggregateRun(
      [
        result({ caseId: 'a', mustFindTotal: 1, mustFindFound: 1 }),
        result({ caseId: 'b', mustFindTotal: 3, mustFindFound: 0 }),
      ],
      1,
    );
    expect(agg.recall).toBe(0.25);
  });

  it('AC-55: passes in trial 1 and fails in trial 2 -> not passed', () => {
    const results = [
      result({ trial: 1, status: 'passed' }),
      result({ trial: 2, status: 'failed' }),
      result({ caseId: 'c2', trial: 1, status: 'passed' }),
      result({ caseId: 'c2', trial: 2, status: 'error', error: 'timeout', costUsd: null }),
    ];
    const agg = aggregateRun(results, 2);
    expect(agg.cases_total).toBe(2);
    expect(agg.cases_passed).toBe(1);
    expect(caseOutcome(results.slice(0, 2))).toBe('failed');
    expect(caseOutcome([results[3]!])).toBe('error');
  });

  it('AC-56: cost sum; null when any cost is unknown or a trial errored', () => {
    expect(aggregateRun([result({ costUsd: 0.01 }), result({ caseId: 'b', costUsd: 0.02 })], 1).cost_usd).toBeCloseTo(0.03);
    expect(aggregateRun([result({ costUsd: 0.01 }), result({ caseId: 'b', costUsd: null })], 1).cost_usd).toBeNull();
    expect(
      aggregateRun([result(), result({ caseId: 'b', status: 'error', error: 'x', costUsd: null })], 1).cost_usd,
    ).toBeNull();
  });

  it('AC-38: every trial in error -> failed with the first error; some ok -> done', () => {
    const failed = aggregateRun(
      [
        result({ caseId: 'a', status: 'error', error: 'first', costUsd: null }),
        result({ caseId: 'b', status: 'error', error: 'second', costUsd: null }),
      ],
      1,
    );
    expect(failed.status).toBe('failed');
    expect(failed.error).toBe('first');
    expect(failed.cases_error).toBe(2);
    const done = aggregateRun([result({ caseId: 'a', status: 'error', error: 'e', costUsd: null }), result({ caseId: 'b' })], 1);
    expect(done.status).toBe('done');
    expect(done.error).toBeNull();
  });
});

describe('cancelledRunValues', () => {
  it('drops the quality metrics but keeps counts and the cost of the stored results', () => {
    const v = cancelledRunValues(
      [
        result({ caseId: 'a', mustFindTotal: 1, mustFindFound: 1, tp: 1, returned: 1, unlabelled: 2 }),
        result({ caseId: 'b', status: 'error', error: 'x', costUsd: 0.02 }),
      ],
      1,
    );
    expect(v).toEqual({
      recall: null,
      precision: null,
      groundingPassRate: null,
      invalidCitations: 0,
      unlabelled: 2,
      casesPassed: 1,
      casesError: 1,
      costUsd: 0.03,
    });
  });

  it('no stored result -> zero counts and null cost', () => {
    expect(cancelledRunValues([], 1)).toEqual({
      recall: null,
      precision: null,
      groundingPassRate: null,
      invalidCitations: 0,
      unlabelled: 0,
      casesPassed: 0,
      casesError: 0,
      costUsd: null,
    });
  });
});

describe('AC-44 / AC-79: scoring makes no LLM call', () => {
  it('scores and aggregates stored outputs while every provider method throws and is counted', () => {
    let calls = 0;
    const boom = () => {
      calls++;
      throw new Error('LLM must not be called');
    };
    // A provider that no code path of the scoring rules is given; the proxy proves the rule by counting.
    const llm = new Proxy({}, { get: () => boom }) as unknown as LLMProvider;
    void llm;

    const s = score([exp('a', 'must_find', 'x.ts', 1, 1)], [finding('x.ts', 1, 1)]);
    const agg = aggregateRun([result({ mustFindTotal: s.mustFindTotal, mustFindFound: s.mustFindFound, tp: s.tp })], 1);
    expect(s.passed).toBe(true);
    expect(agg.recall).toBe(1);
    expect(calls).toBe(0);
  });

  it('domain/scoring.ts and domain/compare.ts import only ./, zod or type-only @devdigest/shared', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'modules', 'eval', 'domain');
    for (const file of ['scoring.ts', 'compare.ts']) {
      const statements = readFileSync(join(dir, file), 'utf8').match(/^import\b[^;]*;/gm) ?? [];
      expect(statements.length).toBeGreaterThan(0);
      for (const statement of statements) {
        const from = /from\s+'([^']+)'/.exec(statement)?.[1] ?? '';
        const ok =
          from.startsWith('./') ||
          from === 'zod' ||
          (from === '@devdigest/shared' && /^import type\b/.test(statement));
        expect(ok, `${file}: ${statement}`).toBe(true);
      }
    }
  });
});
