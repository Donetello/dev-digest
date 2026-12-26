import type { CSSProperties } from "react";

export const s = {
  trigger: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 10px",
    borderRadius: 6,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 13,
    cursor: "pointer",
  } satisfies CSSProperties,
  state: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 8,
    padding: 8,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0 } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "7px 8px",
    borderRadius: 6,
    fontSize: 12.5,
    color: "var(--text-primary)",
    textDecoration: "none",
  } satisfies CSSProperties,
  summary: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  shown: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
} as const;
