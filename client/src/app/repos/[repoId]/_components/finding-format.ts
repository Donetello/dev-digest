/* How a finding and a run log are shown. Shared by the PR page and the multi-agent pages. */
import type { LogLine } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";

/** Severity → CSS colour token (FindingCard accent, trace drawer badge). */
export const SEV_COLOR: Record<string, string> = {
  CRITICAL: "var(--crit)",
  WARNING: "var(--warn)",
  SUGGESTION: "var(--sugg)",
  INFO: "var(--info)",
};

/** Fallback colour for an unknown severity. */
export const SEV_COLOR_FALLBACK = "var(--text-muted)";

/** Colour token for a finding severity (fallback for a level the UI does not know). */
export function severityColor(severity: string): string {
  return SEV_COLOR[severity] ?? SEV_COLOR_FALLBACK;
}

/** Format a finding's line range ("11" when single-line, else "11-15"). */
export function lineLabel(f: Pick<FindingRecord, "start_line" | "end_line">): string {
  return f.start_line === f.end_line ? `${f.start_line}` : `${f.start_line}-${f.end_line}`;
}

interface RawEvent {
  t: string;
  kind: string;
  msg: string;
}

/** Map run-bus events to the LiveLogStream LogLine shape. */
export function eventsToLog(events: RawEvent[]): LogLine[] {
  return events.map((e) => ({ t: e.t, k: e.kind as LogLine["k"], m: e.msg }));
}
