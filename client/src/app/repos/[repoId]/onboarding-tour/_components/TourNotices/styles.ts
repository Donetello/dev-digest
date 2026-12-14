import type { CSSProperties } from "react";

export const s = {
  wrap: { display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 } satisfies CSSProperties,
  list: { listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  item: {
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "10px 12px",
    border: "1px solid var(--border-strong)",
    borderRadius: 8,
    background: "var(--bg-surface)",
    fontSize: 13.5,
    lineHeight: 1.5,
    color: "var(--text-primary)",
  } satisfies CSSProperties,
  icon: { display: "inline-flex", paddingTop: 2, color: "var(--text-primary)" } satisfies CSSProperties,
  badge: {
    flex: "0 0 auto",
    padding: "1px 8px",
    borderRadius: 999,
    background: "var(--bg-hover)",
    color: "var(--text-primary)",
    fontSize: 12,
    fontWeight: 600,
  } satisfies CSSProperties,
  body: { flex: 1, minWidth: 0, overflowWrap: "anywhere" } satisfies CSSProperties,
  action: { display: "inline-block", marginLeft: 10 } satisfies CSSProperties,
  link: { marginLeft: 10, color: "var(--accent-text)", textDecoration: "underline" } satisfies CSSProperties,
  status: { margin: 0, fontSize: 13, color: "var(--text-secondary)", minHeight: 0 } satisfies CSSProperties,
} as const;
