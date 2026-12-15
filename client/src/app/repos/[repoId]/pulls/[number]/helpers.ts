/** Pure helpers shared by the PR detail route's components. */
import type { LogLine } from "@devdigest/ui";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";
import {
  SCORE_OK_MIN,
  SCORE_WARN_MIN,
  SEV_COLOR,
  SEV_COLOR_FALLBACK,
  TAB_ALIASES,
  TAB_DEFAULT,
  TAB_DIFF,
  VERDICT_COLOR_FALLBACK,
  VERDICT_META,
} from "./constants";

/** Colour token for a finding severity (fallback for a level the UI does not know). */
export function severityColor(severity: string): string {
  return SEV_COLOR[severity] ?? SEV_COLOR_FALLBACK;
}

/** Colour token for a review verdict (fallback when the run has no verdict yet). */
export function verdictColor(verdict: string | null | undefined): string {
  const meta = verdict ? (VERDICT_META as Record<string, { c: string } | undefined>)[verdict] : undefined;
  return meta?.c ?? VERDICT_COLOR_FALLBACK;
}

/** The tab to show for a ?tab value (aliases resolved, default when absent). */
export function resolveTab(raw: string | null | undefined): string {
  if (!raw) return TAB_DEFAULT;
  return TAB_ALIASES[raw] ?? raw;
}

/** The address of Files changed with a file (and a line) opened: `?tab=diff&file=<path>&line=<n>` (AC-53). */
export function briefFileHref(repoId: string, number: string, path: string, line: number | null): string {
  const lineQuery = line !== null && Number.isInteger(line) && line >= 1 ? `&line=${line}` : "";
  return `/repos/${repoId}/pulls/${number}?tab=${TAB_DIFF}&file=${encodeURIComponent(path)}${lineQuery}`;
}

/**
 * The file (and line) an address names, or null. `line` counts only as a whole number from 1 up, and only
 * together with a `file`; anything else is ignored (AC-56). The path is data: it is only compared to the files.
 */
export function readFileTarget(search: { get(name: string): string | null }): { path: string; line: number | null } | null {
  const path = search.get("file");
  if (!path) return null;
  const raw = search.get("line");
  const line = raw !== null && /^[0-9]+$/.test(raw) ? Number(raw) : null;
  return { path, line: line !== null && Number.isSafeInteger(line) && line >= 1 ? line : null };
}

/** Colour token for a 0-100 review score: ≥75 ok, ≥50 warn, else crit. */
export function scoreColor(score: number): string {
  return score >= SCORE_OK_MIN ? "var(--ok)" : score >= SCORE_WARN_MIN ? "var(--warn)" : "var(--crit)";
}

/** Findings of each run, keyed by run id (reviews without a run id are skipped). */
export function findingsByRun(reviews: ReviewRecord[]): Map<string, FindingRecord[]> {
  const map = new Map<string, FindingRecord[]>();
  for (const r of reviews) {
    if (!r.run_id) continue;
    map.set(r.run_id, [...(map.get(r.run_id) ?? []), ...r.findings]);
  }
  return map;
}

/** Findings of each agent's newest review (reviews come newest-first). Older reviews may target an
 *  earlier head commit, so their line numbers would mark the wrong lines of the current diff.
 *  The server's Smart Diff applies the same rule (`latestFindingRefs` in server/src/modules/reviews/domain.ts),
 *  so the group counters agree with the marked lines; change both together. */
export function latestFindingsPerAgent(reviews: ReviewRecord[]): FindingRecord[] {
  const seen = new Set<string>();
  const out: FindingRecord[] = [];
  for (const r of reviews) {
    const key = r.agent_id ?? r.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(...r.findings);
  }
  return out;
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
