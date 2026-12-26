import { describe, expect, it } from 'vitest';
import {
  MIN_DECISIONS,
  performanceOf,
  previousPeriod,
  totalsOf,
  type AgentRef,
  type RunFact,
} from '../src/modules/performance/domain.js';

/** The aggregation rules of SPEC-06, without a database. */
const run = (over: Partial<RunFact> = {}): RunFact => ({
  agentId: 'a1',
  agentName: 'Security',
  model: 'm1',
  ranAt: new Date('2026-12-10T10:00:00Z'),
  status: 'done',
  source: 'local',
  durationMs: 1000,
  costUsd: 0.1,
  costSource: 'billed',
  findings: 0,
  accepted: 0,
  dismissed: 0,
  ...over,
});

const period = { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-13T00:00:00Z') };
const now = new Date('2026-12-26T00:00:00Z');
const agents: AgentRef[] = [
  { id: 'a1', name: 'Security' },
  { id: 'a2', name: 'Performance' },
  { id: 'a3', name: 'Never ran' },
];
const view = (runs: RunFact[], previousRuns: RunFact[] = []) =>
  performanceOf({ period, now, agents, runs, previousRuns, latestRunAt: null });

describe('totalsOf', () => {
  it('has no invented zeros for a set without runs', () => {
    expect(totalsOf([])).toMatchObject({
      runs: 0,
      totalCostUsd: null,
      avgCostUsd: null,
      avgDurationMs: null,
      acceptRate: null,
      smallSample: false,
      lastRunAt: null,
    });
  });

  it('counts failed and cancelled runs, but averages only over what was recorded', () => {
    const totals = totalsOf([
      run({ costUsd: 0.2, durationMs: 3000 }),
      run({ costUsd: 0.4, durationMs: 5000 }),
      run({ status: 'failed', costUsd: null, costSource: null, durationMs: 10 }),
      run({ status: 'cancelled', costUsd: null, costSource: null, durationMs: null }),
    ]);
    expect(totals).toMatchObject({ runs: 4, failed: 1, cancelled: 1, runsWithCost: 2, avgDurationMs: 4000 });
    expect(totals.totalCostUsd).toBeCloseTo(0.6);
    expect(totals.avgCostUsd).toBeCloseTo(0.3);
  });

  it('keeps a real zero cost apart from an unknown one', () => {
    expect(totalsOf([run({ costUsd: 0 })])).toMatchObject({ totalCostUsd: 0, avgCostUsd: 0, runsWithCost: 1 });
    expect(totalsOf([run({ costUsd: null })])).toMatchObject({ totalCostUsd: null, avgCostUsd: null });
  });

  it('calls a cost billed only when the provider reported it', () => {
    const totals = totalsOf([
      run({ costUsd: 0.1, costSource: 'billed' }),
      run({ costUsd: 0.2, costSource: 'estimate' }),
      run({ costUsd: 0.4, costSource: null }),
    ]);
    expect(totals).toMatchObject({ billedCostUsd: 0.1, runsBilled: 1, runsWithCost: 3 });
    expect(totals.totalCostUsd).toBeCloseTo(0.7);
  });

  it('leaves undecided findings out of the accept rate', () => {
    expect(totalsOf([run({ findings: 9, accepted: 3, dismissed: 1 })]).acceptRate).toBe(0.75);
    expect(totalsOf([run({ findings: 9 })]).acceptRate).toBeNull();
    expect(totalsOf([run({ findings: 2, dismissed: 2 })]).acceptRate).toBe(0);
  });

  it(`marks fewer than ${MIN_DECISIONS} decisions as a small sample`, () => {
    expect(totalsOf([run({ accepted: MIN_DECISIONS - 1 })]).smallSample).toBe(true);
    expect(totalsOf([run({ accepted: MIN_DECISIONS })]).smallSample).toBe(false);
  });
});

describe('performanceOf', () => {
  const runs = [
    run({ costUsd: 0.5, accepted: 1, dismissed: 0 }),
    run({ agentId: 'a2', model: 'm2', costUsd: 0.01, accepted: 1, dismissed: 3 }),
    run({ agentId: 'a2', model: 'm1', costUsd: 0.02 }),
    run({ agentId: null, agentName: 'Old one', model: null, costUsd: 0.07 }),
    run({ agentId: null, agentName: null, costUsd: null, costSource: null, status: 'failed' }),
  ];

  it('gives every agent the totals of its own runs, also a deleted one and one that never ran', () => {
    const { agents: rows } = view(runs);
    expect(rows.map((r) => [r.key, r.agentName, r.runs])).toEqual([
      ['a1', 'Security', 1],
      ['a2', 'Performance', 2],
      ['a3', 'Never ran', 0],
      ['other:Old one', 'Old one', 1],
      ['other', null, 1],
    ]);
    expect(rows[1]).toMatchObject(totalsOf(runs.filter((r) => r.agentId === 'a2')));
  });

  it('splits the total cost by agent and by model without losing a run', () => {
    const p = view(runs);
    const total = (parts: { costUsd: number }[]) => parts.reduce((sum, x) => sum + x.costUsd, 0);
    expect(p.totals.totalCostUsd).toBeCloseTo(0.6);
    expect(total(p.costByAgent)).toBeCloseTo(0.6);
    expect(total(p.costByModel)).toBeCloseTo(0.6);
    expect(p.costByModel).toContainEqual({ key: 'unknown', label: null, costUsd: 0.07, source: 'billed' });
    expect(p.agents.reduce((sum, a) => sum + a.runs, 0)).toBe(p.totals.runs);
  });

  it('says of every part whether it was billed', () => {
    const p = view([
      run({ model: 'paid' }),
      run({ model: 'guessed', costSource: 'estimate' }),
      run({ model: 'old', costSource: null }),
      run({ model: 'both' }),
      run({ model: 'both', costSource: 'estimate' }),
    ]);
    expect(Object.fromEntries(p.costByModel.map((s) => [s.key, s.source]))).toEqual({
      paid: 'billed',
      guessed: 'estimate',
      old: 'estimate',
      both: 'mixed',
    });
    expect(p.costByAgent.map((s) => s.source)).toEqual(['mixed']);
  });

  it('pools the decisions of all agents instead of averaging their rates', () => {
    // 100% of 1 and 25% of 4: the mean of the rates would be 62.5%.
    expect(view(runs).totals.acceptRate).toBe(0.4);
  });

  it('takes the most active agent by runs, not by cost, and reports a tie', () => {
    expect(view(runs).mostActive).toEqual({ agentId: 'a2', agentName: 'Performance', runs: 2, tiedWith: 0 });
    const tie = [run(), run({ agentId: 'a2', ranAt: new Date('2026-12-11T00:00:00Z') })];
    expect(view(tie).mostActive).toMatchObject({ agentId: 'a2', runs: 1, tiedWith: 1 });
    expect(view([]).mostActive).toBeNull();
  });

  it('spreads the runs over the period, both ends included', () => {
    const trend = view([
      run({ ranAt: period.from }),
      run({ ranAt: new Date('2026-12-12T23:59:59Z') }),
      run({ ranAt: new Date('2026-12-12T23:59:59Z') }),
    ]).runsTrend;
    expect(trend).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2]);
  });

  it('knows no previous cost when there was none', () => {
    expect(view(runs).previousCostUsd).toBeNull();
    expect(view(runs, [run({ costUsd: 0.3 })]).previousCostUsd).toBe(0.3);
  });
});

describe('previousPeriod', () => {
  it('is equally long and ends where the period begins', () => {
    expect(previousPeriod(period, now)).toEqual({ from: new Date('2026-11-19T00:00:00Z'), to: period.from });
    expect(previousPeriod({ from: new Date('2026-12-25T00:00:00Z'), to: null }, now).from).toEqual(
      new Date('2026-12-24T00:00:00Z'),
    );
  });

  it('does not count days that have not come', () => {
    const today = { from: new Date('2026-12-26T00:00:00Z'), to: null };
    const at10 = new Date('2026-12-26T10:00:00Z');
    const expected = { from: new Date('2026-12-25T14:00:00Z'), to: today.from };
    expect(previousPeriod(today, at10)).toEqual(expected);
    expect(previousPeriod({ ...today, to: new Date('2027-12-31T00:00:00Z') }, at10)).toEqual(expected);
    const future = new Date('2027-01-01T00:00:00Z');
    expect(previousPeriod({ from: future, to: null }, at10)).toEqual({ from: future, to: future });
  });
});
