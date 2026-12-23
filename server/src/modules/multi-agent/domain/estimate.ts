/** What an agent can be expected to take and to cost, from its latest runs. */

/** How many of an agent's newest runs an estimate reads. */
export const ESTIMATE_RUNS = 5;

export interface EstimateRun {
  durationMs: number | null;
  costUsd: number | null;
}

export interface Estimate {
  durationMs: number | null;
  costUsd: number | null;
  runsUsed: number;
}

export interface AgentEstimate extends Estimate {
  agentId: string;
}

/** The median of the known values; with an even count the mean of the two middle ones. */
function median(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (known.length === 0) return null;
  const middle = Math.floor(known.length / 2);
  return known.length % 2 === 1 ? known[middle]! : (known[middle - 1]! + known[middle]!) / 2;
}

/** `runs` are the runs that count, already limited to the newest ones. */
export function estimate(runs: EstimateRun[]): Estimate {
  return {
    durationMs: median(runs.map((r) => r.durationMs)),
    costUsd: median(runs.map((r) => r.costUsd)),
    runsUsed: runs.length,
  };
}
