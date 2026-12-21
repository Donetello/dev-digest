import { describe, it, expect, beforeEach } from 'vitest';
import { EvalReadService } from '../src/modules/eval/read-service.js';
import { aggregateRun } from '../src/modules/eval/domain/scoring.js';
import type {
  CaseSnapshot,
  Expectation,
  RunRecord,
  TrialResultRecord,
} from '../src/modules/eval/domain/types.js';
import { MemoryEvalRepo } from './helpers/eval-memory-repo.js';

const WS = 'ws-1';
const AGENT = { kind: 'agent' as const, id: 'agent-1' };

const mustFind = (id: string): Expectation => ({
  id,
  kind: 'must_find',
  file: 'src/a.ts',
  start_line: 11,
  end_line: 11,
  severity: 'CRITICAL',
  category: 'bug',
  title: 't',
});

const snap = (id: string, over: Partial<CaseSnapshot> = {}): CaseSnapshot => ({
  id,
  revision: 1,
  name: `case ${id}`,
  input_diff: `diff ${id}`,
  pr_meta: { title: 'T', description: null },
  expectations: [mustFind(`e-${id}`)],
  ...over,
});

const result = (runId: string, caseId: string, passed: boolean, trial = 1): TrialResultRecord => ({
  runId,
  caseId,
  caseRevision: 1,
  trial,
  status: passed ? 'passed' : 'failed',
  error: null,
  grounded: [],
  dropped: [],
  foundExpectationIds: passed ? [`e-${caseId}`] : [],
  returned: passed ? 1 : 0,
  mustFindTotal: 1,
  mustFindFound: passed ? 1 : 0,
  tp: passed ? 1 : 0,
  violations: 0,
  unlabelled: 0,
  durationMs: 10,
  costUsd: 0.01,
  finishedAt: new Date(),
});

describe('EvalReadService', () => {
  let repo: MemoryEvalRepo;
  let svc: EvalReadService;
  let clock = Date.parse('2026-01-01T00:00:00Z');

  /** Insert a finished run with its results straight into the in-memory repo. */
  const addRun = (
    cases: CaseSnapshot[],
    passedIds: string[],
    over: Partial<RunRecord> = {},
  ): RunRecord => {
    const id = `run-${repo.runs.size + 1}`;
    const results = cases.map((c) => result(id, c.id, passedIds.includes(c.id)));
    const agg = aggregateRun(results, 1);
    const run: RunRecord = {
      id,
      workspaceId: WS,
      owner: AGENT,
      hostAgentId: null,
      ownerName: 'Agent',
      scope: 'full',
      caseId: null,
      status: 'done',
      error: null,
      startedAt: new Date((clock += 60_000)),
      finishedAt: new Date(clock + 1000),
      trials: 1,
      agentVersion: 1,
      skillVersion: null,
      provider: 'openrouter',
      model: 'm',
      strategy: 'single-pass',
      systemPrompt: 'prompt',
      datasetVersion: 1,
      casesSnapshot: cases,
      caseTrialsTotal: cases.length,
      caseTrialsCompleted: cases.length,
      recall: agg.recall,
      precision: agg.precision,
      groundingPassRate: agg.grounding_pass_rate,
      invalidCitations: agg.invalid_citations,
      unlabelled: agg.unlabelled,
      casesTotal: cases.length,
      casesPassed: agg.cases_passed,
      casesError: agg.cases_error,
      costUsd: agg.cost_usd,
      durationMs: 1000,
      ...over,
    };
    repo.runs.set(id, run);
    repo.results.push(...results);
    return run;
  };

  const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `c${from + i}`);

  beforeEach(() => {
    repo = new MemoryEvalRepo();
    repo.agents.set('agent-1', {
      id: 'agent-1',
      name: 'Agent',
      enabled: true,
      version: 1,
      provider: 'openrouter',
      model: 'm',
      strategy: 'single-pass',
      systemPrompt: 'p',
    });
    svc = new EvalReadService({ evalRepo: repo });
  });

  it('AC-88: shared cases are the ones with equal fingerprint; metrics equal scoring only those', async () => {
    const olderCases = ids(8).map((id) => snap(id));
    const newerCases = [...ids(7).map((id) => snap(id)), snap('c9'), snap('c10')];
    // c8 left out of the newer run; c9 and c10 are new
    const a = addRun(olderCases, ids(8));
    const b = addRun(newerCases, ids(7, 1).slice(0, 5));
    const cmp = await svc.compare(WS, b.id, a.id); // order of ids does not matter
    expect(cmp.older.id).toBe(a.id);
    expect(cmp.newer.id).toBe(b.id);
    expect(cmp.dataset_differs).toBe(true);
    expect(cmp.shared.cases).toBe(7);
    expect(cmp.shared.older.cases_passed).toBe(7);
    expect(cmp.shared.newer.cases_passed).toBe(5);
    const expected = aggregateRun(
      repo.results.filter((r) => r.runId === b.id && ids(7).includes(r.caseId)),
      1,
    );
    expect(cmp.shared.newer.recall).toBe(expected.recall);
  });

  it('EC-36: an edited case is not shared', async () => {
    const a = addRun([snap('c1'), snap('c2')], ['c1', 'c2']);
    const b = addRun([snap('c1'), snap('c2', { input_diff: 'edited' })], ['c1', 'c2']);
    const cmp = await svc.compare(WS, a.id, b.id);
    expect(cmp.shared.cases).toBe(1);
    expect(cmp.dataset_differs).toBe(true);
  });

  it('AC-89: identical datasets do not differ', async () => {
    const cases = [snap('c1'), snap('c2')];
    const a = addRun(cases, ['c1', 'c2']);
    const b = addRun(cases, ['c1']);
    const cmp = await svc.compare(WS, a.id, b.id);
    expect(cmp.dataset_differs).toBe(false);
    expect(cmp.shared.cases).toBe(2);
  });

  it('AC-91: changed_cases lists exactly the flipped cases', async () => {
    const cases = ids(4).map((id) => snap(id));
    const a = addRun(cases, ['c1', 'c2', 'c3']);
    const b = addRun(cases, ['c1', 'c4']);
    const cmp = await svc.compare(WS, a.id, b.id);
    expect(cmp.changed_cases.map((c) => [c.case_id, c.older, c.newer]).sort()).toEqual([
      ['c2', 'passed', 'failed'],
      ['c3', 'passed', 'failed'],
      ['c4', 'failed', 'passed'],
    ]);
  });

  it('AC-87: a cancelled run is not comparable (422); other workspace or unknown -> 404', async () => {
    const a = addRun([snap('c1')], ['c1']);
    const b = addRun([snap('c1')], ['c1'], { status: 'cancelled' });
    await expect(svc.compare(WS, a.id, b.id)).rejects.toMatchObject({ code: 'not_comparable', statusCode: 422 });
    await expect(svc.compare(WS, a.id, 'nope')).rejects.toMatchObject({ statusCode: 404 });
    await expect(svc.compare('other-ws', a.id, a.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('runs of different owners are not comparable', async () => {
    const a = addRun([snap('c1')], ['c1']);
    const b = addRun([snap('c1')], ['c1'], { owner: { kind: 'agent', id: 'agent-2' } });
    await expect(svc.compare(WS, a.id, b.id)).rejects.toMatchObject({ code: 'not_comparable' });
  });

  it('AC-44: compare reads stored results only (the repo has no llm; deps carry no llm)', async () => {
    const a = addRun([snap('c1')], ['c1']);
    const b = addRun([snap('c1')], []);
    // The service is built from the repo alone: nothing it could call a model with.
    const cmp = await new EvalReadService({ evalRepo: repo }).compare(WS, a.id, b.id);
    expect(cmp.changed_cases).toHaveLength(1);
  });

  it('listRuns: full runs only, every status, newest first, since filter', async () => {
    const r1 = addRun([snap('c1')], ['c1']);
    const r2 = addRun([snap('c1')], [], { status: 'failed' });
    addRun([snap('c1')], ['c1'], { scope: 'single_case', caseId: 'c1' });
    const all = await svc.listRuns(WS, AGENT);
    expect(all.map((r) => r.id)).toEqual([r2.id, r1.id]);
    const recent = await svc.listRuns(WS, AGENT, new Date(r2.startedAt.getTime() - 1));
    expect(recent.map((r) => r.id)).toEqual([r2.id]);
    await expect(svc.listRuns(WS, { kind: 'agent', id: 'nope' })).rejects.toMatchObject({ statusCode: 404 });
  });

  it('getRun returns the run with its results; unknown -> 404', async () => {
    const r = addRun([snap('c1')], ['c1']);
    const d = await svc.getRun(WS, r.id);
    expect(d.results).toHaveLength(1);
    await expect(svc.getRun(WS, 'nope')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('dashboard: last_run is the newest done full run, spark the last 10 oldest first, recent 20', async () => {
    const cases = [snap('c1')];
    const created = Array.from({ length: 25 }, () => addRun(cases, ['c1']));
    addRun(cases, [], { status: 'failed' });
    const dash = await svc.dashboard(WS);
    expect(dash.agents).toHaveLength(1);
    const a = dash.agents[0]!;
    expect(a.lastRun?.id).toBe(created[24]!.id);
    expect(a.spark).toHaveLength(10);
    expect(a.spark[9]!.id).toBe(created[24]!.id);
    expect(a.spark[0]!.id).toBe(created[15]!.id);
    expect(dash.recentRuns).toHaveLength(20);
    expect(dash.recentRuns[0]!.status).toBe('failed');
  });
});
