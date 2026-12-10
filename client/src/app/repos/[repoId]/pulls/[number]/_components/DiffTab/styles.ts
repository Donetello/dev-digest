import type { CSSProperties } from "react";

export const s = {
  actions: { display: "inline-flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  order: {
    display: "inline-flex",
    alignItems: "center",
    border: "1px solid var(--border)",
    borderRadius: 7,
    padding: 2,
    gap: 2,
  } satisfies CSSProperties,
  note: { margin: "0 0 10px", fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
} as const;
