import type { Finding } from '@devdigest/shared';
import type {
  DroppedRecord,
  Expectation,
  ResultFinding,
  TrialResultRecord,
  TrialStatus,
} from './types.js';
import { rangesOverlap } from './validate.js';

/**
 * Scoring is code, never a model: it reads stored findings and expectations
 * only. Match = same file and overlapping [start_line, end_line], nothing else.
 */

export interface TrialScore {
  grounded: ResultFinding[];
  dropped: DroppedRecord[];
  foundIds: string[];
  mustFindTotal: number;
  mustFindFound: number;
  tp: number;
  violations: number;
  unlabelled: number;
  returned: number;
  passed: boolean;
}

export function scoreTrial(input: {
  expectations: Expectation[];
  grounded: Finding[];
  dropped: { finding: Finding; reason: string }[];
}): TrialScore {
  const { expectations } = input;
  const mustFind = expectations.filter((e) => e.kind === 'must_find');
  const foundSet = new Set<string>();
  let tp = 0;
  let violations = 0;
  let unlabelled = 0;

  const grounded: ResultFinding[] = input.grounded.map((f) => {
    const matched = expectations.filter((e) => rangesOverlap(e, f));
    const hitsFind = matched.filter((e) => e.kind === 'must_find');
    const hitsNot = matched.filter((e) => e.kind === 'must_not_flag');
    for (const e of hitsFind) foundSet.add(e.id);
    if (hitsFind.length > 0) tp++;
    if (hitsNot.length > 0 || expectations.length === 0) violations++;
    else if (hitsFind.length === 0) unlabelled++;
    return {
      file: f.file,
      start_line: f.start_line,
      end_line: f.end_line,
      severity: f.severity,
      category: f.category,
      title: f.title,
      matched_expectation_ids: matched.map((e) => e.id),
    };
  });

  const dropped: DroppedRecord[] = input.dropped.map((d) => ({
    file: d.finding.file,
    start_line: d.finding.start_line,
    end_line: d.finding.end_line,
    title: d.finding.title,
    reason: d.reason,
  }));

  const foundIds = mustFind.filter((e) => foundSet.has(e.id)).map((e) => e.id);
  return {
    grounded,
    dropped,
    foundIds,
    mustFindTotal: mustFind.length,
    mustFindFound: foundIds.length,
    tp,
    violations,
    unlabelled,
    returned: grounded.length + dropped.length,
    passed: foundIds.length === mustFind.length && violations === 0,
  };
}

// ---------------------------------------------------------------- aggregation

type Scored = Pick<
  TrialResultRecord,
  | 'caseId'
  | 'trial'
  | 'status'
  | 'error'
  | 'grounded'
  | 'dropped'
  | 'returned'
  | 'mustFindTotal'
  | 'mustFindFound'
  | 'tp'
  | 'violations'
  | 'unlabelled'
  | 'costUsd'
>;

export interface RunAggregate {
  recall: number | null;
  precision: number | null;
  grounding_pass_rate: number | null;
  invalid_citations: number;
  unlabelled: number;
  cases_total: number;
  cases_passed: number;
  cases_error: number;
  cost_usd: number | null;
  status: 'done' | 'failed';
  error: string | null;
}

const ratio = (num: number, den: number): number | null => (den === 0 ? null : num / den);

function mean(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length === 0 ? null : present.reduce((a, b) => a + b, 0) / present.length;
}

/** AC-55: passed in every non-error trial -> passed; all trials errored -> error; else failed. */
export function caseOutcome(results: Pick<Scored, 'status'>[]): TrialStatus | null {
  if (results.length === 0) return null;
  const ok = results.filter((r) => r.status !== 'error');
  if (ok.length === 0) return 'error';
  return ok.every((r) => r.status === 'passed') ? 'passed' : 'failed';
}

function groupByCase<T extends Pick<Scored, 'caseId'>>(results: T[]): Map<string, T[]> {
  const byCase = new Map<string, T[]>();
  for (const r of results) {
    const list = byCase.get(r.caseId);
    if (list) list.push(r);
    else byCase.set(r.caseId, [r]);
  }
  return byCase;
}

export interface CancelledRunValues {
  recall: null;
  precision: null;
  groundingPassRate: null;
  invalidCitations: number;
  unlabelled: number;
  casesPassed: number;
  casesError: number;
  costUsd: number | null;
}

/** A cancelled run has no quality metrics; it keeps the counts and the cost of what was stored. */
export function cancelledRunValues(results: Scored[], trials: number): CancelledRunValues {
  const agg = aggregateRun(results, trials);
  return {
    recall: null,
    precision: null,
    groundingPassRate: null,
    invalidCitations: agg.invalid_citations,
    unlabelled: agg.unlabelled,
    casesPassed: agg.cases_passed,
    casesError: agg.cases_error,
    costUsd: results.length === 0 ? null : agg.cost_usd,
  };
}

/** `results` come in case order, then trial order. */
export function aggregateRun(results: Scored[], _trials: number): RunAggregate {
  const okResults = results.filter((r) => r.status !== 'error');

  const trialNumbers = [...new Set(okResults.map((r) => r.trial))].sort((a, b) => a - b);
  const perTrial = trialNumbers.map((t) => {
    const pool = okResults.filter((r) => r.trial === t);
    const sum = (pick: (r: Scored) => number) => pool.reduce((n, r) => n + pick(r), 0);
    return {
      recall: ratio(sum((r) => r.mustFindFound), sum((r) => r.mustFindTotal)),
      precision: ratio(sum((r) => r.tp), sum((r) => r.tp + r.violations)),
      grounding: ratio(sum((r) => r.grounded.length), sum((r) => r.returned)),
    };
  });

  let casesPassed = 0;
  let casesError = 0;
  const byCase = groupByCase(results);
  for (const list of byCase.values()) {
    const outcome = caseOutcome(list);
    if (outcome === 'passed') casesPassed++;
    else if (outcome === 'error') casesError++;
  }

  const firstError = results.find((r) => r.status === 'error');
  const allError = results.length > 0 && okResults.length === 0;
  const cost = results.some((r) => r.costUsd === null)
    ? null
    : results.length === 0
      ? null
      : results.reduce((n, r) => n + (r.costUsd ?? 0), 0);

  return {
    recall: mean(perTrial.map((p) => p.recall)),
    precision: mean(perTrial.map((p) => p.precision)),
    grounding_pass_rate: mean(perTrial.map((p) => p.grounding)),
    invalid_citations: okResults.reduce((n, r) => n + r.dropped.length, 0),
    unlabelled: okResults.reduce((n, r) => n + r.unlabelled, 0),
    cases_total: byCase.size,
    cases_passed: casesPassed,
    cases_error: casesError,
    cost_usd: cost,
    status: allError || results.length === 0 ? 'failed' : 'done',
    error: allError ? (firstError?.error ?? 'All trials failed') : results.length === 0 ? 'No results' : null,
  };
}
