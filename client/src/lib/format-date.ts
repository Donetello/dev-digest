/** Date formatting shared by the diff viewer, the PR detail route and the Skills Lab. */

/** Locale date-time for an ISO timestamp; the raw string when it does not parse. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

/** ISO timestamp → YYYY-MM-DD in the viewer's time zone; the raw string when it does not parse. */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("sv-SE");
}

/**
 * Compact age of an ISO timestamp ("now", "5m", "3h", "2d"); null when it is missing or does not
 * parse. Wrap it with the `common.time.ago` message for "3h ago".
 */
export function compactAge(iso: string | null | undefined, now: number = Date.now()): string | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const m = Math.max(0, Math.round((now - then) / 60_000));
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
