import type { CSSProperties } from "react";

export const s = {
  nav: { minWidth: 0 } satisfies CSSProperties,
  title: {
    margin: "0 0 8px",
    fontSize: 11.5,
    fontWeight: 600,
    letterSpacing: "0.06em",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" } satisfies CSSProperties,
  link: {
    display: "block",
    minHeight: 28,
    padding: "5px 10px",
    borderLeftWidth: 2,
    borderLeftStyle: "solid",
    borderLeftColor: "var(--border)",
    color: "var(--text-secondary)",
    fontSize: 13.5,
    textDecoration: "none",
  } satisfies CSSProperties,
  current: {
    borderLeftColor: "var(--accent)",
    color: "var(--text-primary)",
    fontWeight: 700,
  } satisfies CSSProperties,
} as const;
