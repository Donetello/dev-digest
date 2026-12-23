/** Status and totals of a multi-agent run, from its agent runs. */

export interface TotalledRun {
  status: string | null;
  durationMs: number | null;
  costUsd: number | null;
}

export interface RunTotals {
  status: 'running' | 'finished';
  /** The longest known duration (the agents run in parallel); null until the run is finished. */
  totalDurationMs: number | null;
  /** The sum of the known costs; null when none is known. */
  totalCostUsd: number | null;
  /** False when the cost of any finished agent run is unknown. */
  costComplete: boolean;
}

const known = (values: (number | null)[]): number[] => values.filter((v): v is number => v !== null);

export function runTotals(runs: TotalledRun[]): RunTotals {
  const running = runs.some((r) => r.status === 'running');
  const durations = known(runs.map((r) => r.durationMs));
  const costs = known(runs.map((r) => r.costUsd));
  return {
    status: running ? 'running' : 'finished',
    totalDurationMs: running || durations.length === 0 ? null : Math.max(...durations),
    totalCostUsd: costs.length === 0 ? null : costs.reduce((sum, cost) => sum + cost, 0),
    costComplete: runs.every((r) => r.status === 'running' || r.costUsd !== null),
  };
}
