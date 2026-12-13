import type { CSSProperties } from "react";

export const s = {
  /* Two cards side by side (design: `1fr 1fr`, gap 16); one column when there is no room for two. */
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
    gap: 16,
    alignItems: "stretch",
  } satisfies CSSProperties,
  card: { height: "100%" } satisfies CSSProperties,
  /* A card that takes a whole grid row instead of sharing one. */
  fullRow: { gridColumn: "1 / -1" } satisfies CSSProperties,
  description: {
    fontSize: 13.5,
    color: "var(--text-secondary)",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    lineHeight: 1.55,
  } satisfies CSSProperties,
} as const;
