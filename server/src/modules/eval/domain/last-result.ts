import { caseOutcome } from './scoring.js';
import type { CaseLastResult, CaseRecord, TrialResultRecord } from './types.js';

const NEVER_RUN: CaseLastResult = {
  status: 'never_run',
  expected: 0,
  got: 0,
  ranAt: null,
  durationMs: null,
  costUsd: null,
  error: null,
};

/**
 * `trials` = the results of this case in the newest finished run that holds any, in trial order.
 * Status by AC-55 over those trials; `stale` when they ran on another revision of the case;
 * `got` = grounded findings of the latest trial; duration and cost summed (cost null if any is null).
 */
export function lastResultOf(c: Pick<CaseRecord, 'revision' | 'expectations'>, trials: TrialResultRecord[]): CaseLastResult {
  if (trials.length === 0) {
    return { ...NEVER_RUN, expected: c.expectations.filter((e) => e.kind === 'must_find').length };
  }
  const latest = trials[trials.length - 1]!;
  const outcome = caseOutcome(trials)!;
  const stale = trials.some((t) => t.caseRevision !== c.revision);
  return {
    status: stale ? 'stale' : outcome,
    expected: c.expectations.filter((e) => e.kind === 'must_find').length,
    got: latest.grounded.length,
    ranAt: trials.reduce((m, t) => (t.finishedAt > m ? t.finishedAt : m), trials[0]!.finishedAt),
    durationMs: trials.some((t) => t.durationMs !== null)
      ? trials.reduce((n, t) => n + (t.durationMs ?? 0), 0)
      : null,
    costUsd: trials.some((t) => t.costUsd === null) ? null : trials.reduce((n, t) => n + (t.costUsd ?? 0), 0),
    error: trials.find((t) => t.error)?.error ?? null,
  };
}
