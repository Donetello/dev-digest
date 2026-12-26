import { describe, it, expect } from 'vitest';
import { runTotals } from '../src/modules/multi-agent/domain/totals.js';

const run = (status: string | null, durationMs: number | null, costUsd: number | null) => ({
  status,
  durationMs,
  costUsd,
});

describe('totals of a multi-agent run', () => {
  it('sums the known costs; a failed run without a cost makes the total incomplete', () => {
    const totals = runTotals([run('done', 2000, 0.06), run('done', 4000, 0.05), run('failed', 1000, null)]);
    expect(totals.totalCostUsd).toBeCloseTo(0.11);
    expect(totals.costComplete).toBe(false);
  });

  it('does not count the cost of an agent that is still running', () => {
    const totals = runTotals([run('done', 2000, 0.06), run('running', null, null)]);
    expect(totals.totalCostUsd).toBeCloseTo(0.06);
    expect(totals.costComplete).toBe(true);
  });

  it('has no total cost when none is known, never 0', () => {
    expect(runTotals([run('failed', 1000, null)])).toMatchObject({ totalCostUsd: null, costComplete: false });
    expect(runTotals([run('running', null, null)])).toMatchObject({ totalCostUsd: null, costComplete: true });
  });

  it('takes the longest known duration of a finished run', () => {
    const agents = [run('done', 2000, 0.01), run('done', 4000, 0.01)];
    expect(runTotals(agents)).toMatchObject({ status: 'finished', totalDurationMs: 4000 });
    expect(runTotals([...agents, run('cancelled', null, null)]).totalDurationMs).toBe(4000);
    expect(runTotals([run('cancelled', null, null)]).totalDurationMs).toBeNull();
  });

  it('has no total duration while one agent is running', () => {
    expect(runTotals([run('done', 2000, 0.01), run('running', null, null)])).toMatchObject({
      status: 'running',
      totalDurationMs: null,
    });
  });

  it('is finished and empty without runs', () => {
    expect(runTotals([])).toEqual({
      status: 'finished',
      totalDurationMs: null,
      totalCostUsd: null,
      costComplete: true,
    });
  });
});
