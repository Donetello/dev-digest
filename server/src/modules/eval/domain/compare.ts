import type { CaseSnapshot, TrialResultRecord, TrialStatus } from './types.js';
import { aggregateRun, caseOutcome } from './scoring.js';

/** Stable JSON of what a case asks of the model (keys sorted at every level). */
export function caseFingerprint(c: Pick<CaseSnapshot, 'input_diff' | 'pr_meta' | 'expectations'>): string {
  const sorted = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sorted);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(([, x]) => x !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([k, x]) => [k, sorted(x)]),
      );
    }
    return v;
  };
  return JSON.stringify(sorted({ input_diff: c.input_diff, pr_meta: c.pr_meta, expectations: c.expectations }));
}

export interface CompareSide {
  casesSnapshot: CaseSnapshot[];
  results: TrialResultRecord[];
}

export interface CompareMetrics {
  recall: number | null;
  precision: number | null;
  grounding_pass_rate: number | null;
  invalid_citations: number;
  cases_passed: number;
}

export interface Comparison {
  dataset_differs: boolean;
  shared: { cases: number; older: CompareMetrics; newer: CompareMetrics };
  changed_cases: { case_id: string; name: string; older: TrialStatus; newer: TrialStatus }[];
}

function metricsOf(results: TrialResultRecord[]): CompareMetrics {
  const a = aggregateRun(results, 0);
  return {
    recall: a.recall,
    precision: a.precision,
    grounding_pass_rate: a.grounding_pass_rate,
    invalid_citations: a.invalid_citations,
    cases_passed: a.cases_passed,
  };
}

/** Shared case = same id and equal fingerprint in both snapshots. */
export function compareRuns(older: CompareSide, newer: CompareSide): Comparison {
  const newerById = new Map(newer.casesSnapshot.map((c) => [c.id, c]));
  const shared = older.casesSnapshot.filter((c) => {
    const n = newerById.get(c.id);
    return n !== undefined && caseFingerprint(n) === caseFingerprint(c);
  });
  const sharedIds = new Set(shared.map((c) => c.id));

  const pick = (side: CompareSide) => side.results.filter((r) => sharedIds.has(r.caseId));
  const olderResults = pick(older);
  const newerResults = pick(newer);

  const changed: Comparison['changed_cases'] = [];
  for (const c of shared) {
    const o = caseOutcome(olderResults.filter((r) => r.caseId === c.id));
    const n = caseOutcome(newerResults.filter((r) => r.caseId === c.id));
    if (o && n && o !== n) changed.push({ case_id: c.id, name: c.name, older: o, newer: n });
  }

  return {
    dataset_differs:
      shared.length !== older.casesSnapshot.length || shared.length !== newer.casesSnapshot.length,
    shared: { cases: shared.length, older: metricsOf(olderResults), newer: metricsOf(newerResults) },
    changed_cases: changed,
  };
}
