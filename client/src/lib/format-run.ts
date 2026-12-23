/* format-run.ts — how a multi-agent run shows durations and costs (ui.md, rules for all sections).
   An unknown value is "—", never 0. */

import { formatCost } from "./format-cost";

const UNKNOWN = "—";

/** "2m 05s" from whole seconds. */
function minutes(totalSeconds: number): string {
  const rest = String(totalSeconds % 60).padStart(2, "0");
  return `${Math.floor(totalSeconds / 60)}m ${rest}s`;
}

/** Seconds with one decimal ("8.2s"), from 60 s as "2m 05s". */
export function formatRunDuration(ms: number | null): string {
  if (ms == null) return UNKNOWN;
  // Rounded first, so 59.95 s reads "1m 00s" and never "60.0s".
  const tenths = Math.round(ms / 100);
  return tenths < 600 ? `${(tenths / 10).toFixed(1)}s` : minutes(Math.round(ms / 1000));
}

/** Whole seconds ("6s"), for the picker rows and the elapsed time of a running agent. */
export function formatWholeSeconds(ms: number | null): string {
  if (ms == null) return UNKNOWN;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : minutes(seconds);
}

/** Below $1 four decimals ("$0.0600"), from $1 two ("$1.25"). */
export function formatRunCost(usd: number | null): string {
  return formatCost(usd, { digits: usd != null && usd < 1 ? 4 : 2 });
}
