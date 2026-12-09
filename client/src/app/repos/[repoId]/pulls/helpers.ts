import { compactAge } from "@/lib/format-date";
import { SIZE_MEDIUM_MAX, SIZE_SMALL_MAX, type PrMeta, type SizeInfo } from "./constants";

/** Bucket a PR into S/M/L by total changed lines. */
export function sizeOf(pr: PrMeta): SizeInfo {
  const lines = pr.additions + pr.deletions;
  const size = lines < SIZE_SMALL_MAX ? "S" : lines < SIZE_MEDIUM_MAX ? "M" : "L";
  return { size, lines };
}

/**
 * Compact age for the list's UPDATED column ("now", "3h", "2d"); null when the date is missing
 * or does not parse. Wrap it with `common.time.ago` for "3h ago".
 */
export function relativeTime(iso: string | null | undefined, now?: number): string | null {
  return compactAge(iso, now);
}

/**
 * The rows the PR list shows: keep one status (or "all"), match the search text
 * against the title or the PR number, then order by last update ("newest" first
 * unless `sort` is "oldest"; a PR without a date sorts as the oldest).
 */
export function filterAndSortPulls(
  pulls: PrMeta[],
  { status, query, sort }: { status: string; query: string; sort: string },
): PrMeta[] {
  const q = query.trim().toLowerCase();
  return pulls
    .filter((p) => status === "all" || p.status === status)
    .filter((p) => !q || p.title.toLowerCase().includes(q) || String(p.number).includes(q))
    .slice()
    .sort((a, b) => {
      const ta = Date.parse(a.updated_at ?? "") || 0;
      const tb = Date.parse(b.updated_at ?? "") || 0;
      return sort === "oldest" ? ta - tb : tb - ta;
    });
}
