/** Pure helpers shared by the PR detail route's components. */
import type { LogLine } from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SEV_COLOR, SEV_COLOR_FALLBACK, VERDICT_COLOR_FALLBACK, VERDICT_META } from "./constants";

/** Colour token for a finding severity (fallback for a level the UI does not know). */
export function severityColor(severity: string): string {
  return SEV_COLOR[severity] ?? SEV_COLOR_FALLBACK;
}

/** Colour token for a review verdict (fallback when the run has no verdict yet). */
export function verdictColor(verdict: string | null | undefined): string {
  const meta = verdict ? (VERDICT_META as Record<string, { c: string } | undefined>)[verdict] : undefined;
  return meta?.c ?? VERDICT_COLOR_FALLBACK;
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
