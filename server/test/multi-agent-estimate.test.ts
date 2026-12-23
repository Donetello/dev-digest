import { describe, it, expect } from 'vitest';
import { estimate } from '../src/modules/multi-agent/domain/estimate.js';

const run = (durationMs: number | null, costUsd: number | null = null) => ({ durationMs, costUsd });

describe('estimate (AC-9, AC-10)', () => {
  it('takes the median of 6, 7, 8, 9 and 30 s', () => {
    const runs = [9000, 30000, 6000, 8000, 7000].map((ms) => run(ms, ms / 1_000_000));
    expect(estimate(runs)).toEqual({ durationMs: 8000, costUsd: 0.008, runsUsed: 5 });
  });

  it('with an even count takes the mean of the two middle values', () => {
    expect(estimate([run(1, 4), run(9, 1), run(3, 2), run(5, 3)])).toEqual({
      durationMs: 4,
      costUsd: 2.5,
      runsUsed: 4,
    });
  });

  it('takes the median of the known costs only', () => {
    expect(estimate([run(1000, null), run(2000, 0.02), run(3000, 0.04)])).toMatchObject({
      durationMs: 2000,
      costUsd: 0.03,
    });
  });

  it('without runs both values are null; without a price the cost is null', () => {
    expect(estimate([])).toEqual({ durationMs: null, costUsd: null, runsUsed: 0 });
    expect(estimate([run(5000), run(7000)])).toEqual({ durationMs: 6000, costUsd: null, runsUsed: 2 });
  });
});
