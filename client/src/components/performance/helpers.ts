/* helpers — how both performance screens read the totals the server computed. */
import type { PerfTotals } from "@devdigest/shared";

export type CostKind = "billed" | "estimate" | "mixed";

/** Where the cost of a set of runs comes from; null when no run has a cost. */
export function costKindOf(totals: Pick<PerfTotals, "runs_with_cost" | "runs_billed">): CostKind | null {
  if (totals.runs_with_cost === 0) return null;
  if (totals.runs_billed === totals.runs_with_cost) return "billed";
  return totals.runs_billed === 0 ? "estimate" : "mixed";
}

export const decidedOf = (totals: Pick<PerfTotals, "accepted" | "dismissed">) => totals.accepted + totals.dismissed;
