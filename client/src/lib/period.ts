/* period.ts — the period of the Stats tab and of Agent Performance: whole calendar days in the viewer's
   time zone. It lives in the address (?period=…), so a reload and the View link keep it. */

/** `custom` days are YYYY-MM-DD, both included. */
export type Period = { kind: "1d" } | { kind: "30d" } | { kind: "custom"; from: string; to: string };

export const DEFAULT_PERIOD: Period = { kind: "30d" };

/** Local midnight that starts the day; null for anything but a real YYYY-MM-DD. */
export function startOfDay(day: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [y, m, d] = match.slice(1).map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  // 2026-02-31 would silently become March 3.
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

/** Local midnight `days` days away; through the calendar, so a 23- or 25-hour day does not shift it. */
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function dayOf(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function isValidRange(from: string, to: string): boolean {
  const start = startOfDay(from);
  const end = startOfDay(to);
  // The server refuses earlier years: a half-typed "0202" is a valid date too.
  return start !== null && end !== null && start.getFullYear() >= 2000 && start <= end;
}

/** Reads the address; anything unknown or broken is the default period. */
export function parsePeriod(search: { get(name: string): string | null }): Period {
  const kind = search.get("period");
  if (kind === "1d" || kind === "30d") return { kind };
  const from = search.get("from") ?? "";
  const to = search.get("to") ?? "";
  if (kind === "custom" && isValidRange(from, to)) return { kind, from, to };
  return DEFAULT_PERIOD;
}

/** The address parameters of a period, without "?". */
export function periodParams(period: Period): string {
  return new URLSearchParams(
    period.kind === "custom" ? { period: "custom", from: period.from, to: period.to } : { period: period.kind },
  ).toString();
}

/** First and last day of the period. */
export function periodDays(period: Period, now: Date): { from: Date; to: Date } {
  const today = addDays(now, 0);
  if (period.kind === "custom") return { from: startOfDay(period.from)!, to: startOfDay(period.to)! };
  return { from: period.kind === "1d" ? today : addDays(today, -29), to: today };
}

/** What the API gets: `from` inclusive, `to` exclusive. A period that reaches today has no end. */
export function periodQuery(period: Period, now: Date): string {
  const { from, to } = periodDays(period, now);
  const query = new URLSearchParams({ from: from.toISOString() });
  if (period.kind === "custom") query.set("to", addDays(to, 1).toISOString());
  return query.toString();
}
