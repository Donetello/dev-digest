import type { PrMeta } from "@/lib/types";

export function prLabel(pr: PrMeta): string {
  return `#${pr.number} · ${pr.title}`;
}

/** The PRs whose number or title holds the query, newest first. */
export function matchingPulls(pulls: PrMeta[], query: string): PrMeta[] {
  const q = query.trim().toLowerCase();
  return pulls
    .filter((p) => !q || `#${p.number}`.includes(q) || p.title.toLowerCase().includes(q))
    .sort((a, b) => b.number - a.number);
}
