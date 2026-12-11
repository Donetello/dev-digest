import type { CSSProperties } from "react";

export const s = {
  /* The card itself is the kit's `Card`; in the Overview grid it fills its cell. */
  card: { height: "100%" } satisfies CSSProperties,
  message: {
    fontSize: 13,
    color: "var(--text-secondary)",
    margin: 0,
  } satisfies CSSProperties,
  emptyRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  } satisfies CSSProperties,
} as const;
