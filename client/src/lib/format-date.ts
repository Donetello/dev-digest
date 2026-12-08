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
