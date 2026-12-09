import type { CSSProperties } from "react";

/** Co-located styles for VerdictBanner — the verdict block inside a review-run card
    (design prdetail_runs ReviewRunCard: verdict-coloured border + background). */
export const s = {
  wrap: (color: string, bg: string): CSSProperties => ({
    display: "flex",
    gap: 14,
    alignItems: "flex-start",
    padding: 16,
    borderRadius: 10,
    border: `1px solid ${color}`,
    background: bg,
  }),
  iconBox: (color: string): CSSProperties => ({
    width: 36,
    height: 36,
    borderRadius: 9,
    display: "grid",
    placeItems: "center",
    background: "var(--bg-elevated)",
    color,
    flexShrink: 0,
  }),
  main: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  titleRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  label: (color: string): CSSProperties => ({ fontSize: 15, fontWeight: 700, color }),
  counts: { fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
  summary: {
    fontSize: 13,
    lineHeight: 1.55,
    color: "var(--text-secondary)",
    marginTop: 7,
  } satisfies CSSProperties,
  scoreCol: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  } satisfies CSSProperties,
  scoreLabel: {
    fontSize: 10,
    color: "var(--text-muted)",
    letterSpacing: "0.04em",
  } satisfies CSSProperties,
} as const;
