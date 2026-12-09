import { describe, it, expect } from "vitest";
import type { PrMeta } from "@devdigest/shared";
import { filterAndSortPulls, relativeTime } from "./helpers";

describe("relativeTime (Updated column, delegates to compactAge)", () => {
  const NOW = Date.parse("2026-06-01T12:00:00Z");
  it("returns the compact age, or null when missing / unparseable", () => {
    expect(relativeTime("2026-06-01T09:00:00Z", NOW)).toBe("3h");
    expect(relativeTime("2026-06-01T11:55:00Z", NOW)).toBe("5m");
    expect(relativeTime("2026-06-01T12:00:00Z", NOW)).toBe("now");
    expect(relativeTime("2026-05-30T12:00:00Z", NOW)).toBe("2d");
    expect(relativeTime(null, NOW)).toBeNull();
    expect(relativeTime("not a date", NOW)).toBeNull();
  });
});

function pr(o: Partial<PrMeta>): PrMeta {
  return {
    id: `pr-${o.number ?? 1}`,
    number: 1,
    title: "Title",
    author: "someone",
    branch: "feat/x",
    base: "main",
    head_sha: "abc",
    additions: 1,
    deletions: 1,
    files_count: 1,
    status: "needs_review",
    opened_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T00:00:00Z",
    ...o,
  };
}

const PULLS: PrMeta[] = [
  pr({ number: 10, title: "Add rate limiting", status: "needs_review", updated_at: "2026-06-02T00:00:00Z" }),
  pr({ number: 482, title: "Fix login redirect", status: "reviewed", updated_at: "2026-06-03T00:00:00Z" }),
  pr({ number: 7, title: "Rate limiter docs", status: "needs_review", updated_at: "2026-06-01T00:00:00Z" }),
];

const numbers = (list: PrMeta[]) => list.map((p) => p.number);

describe("filterAndSortPulls", () => {
  it("keeps only the selected status, newest first", () => {
    expect(numbers(filterAndSortPulls(PULLS, { status: "needs_review", query: "", sort: "newest" }))).toEqual([10, 7]);
  });

  it('keeps every status for "all" and reverses the order for "oldest"', () => {
    expect(numbers(filterAndSortPulls(PULLS, { status: "all", query: "", sort: "newest" }))).toEqual([482, 10, 7]);
    expect(numbers(filterAndSortPulls(PULLS, { status: "all", query: "", sort: "oldest" }))).toEqual([7, 10, 482]);
  });

  it("matches the search text against the title (case-insensitive) or the PR number", () => {
    expect(numbers(filterAndSortPulls(PULLS, { status: "all", query: "  RATE ", sort: "newest" }))).toEqual([10, 7]);
    expect(numbers(filterAndSortPulls(PULLS, { status: "all", query: "48", sort: "newest" }))).toEqual([482]);
  });

  it("sorts a PR without an update date as the oldest and leaves the input untouched", () => {
    const input = [pr({ number: 1, updated_at: null }), pr({ number: 2, updated_at: "2026-06-05T00:00:00Z" })];
    expect(numbers(filterAndSortPulls(input, { status: "all", query: "", sort: "newest" }))).toEqual([2, 1]);
    expect(numbers(input)).toEqual([1, 2]);
  });
});
