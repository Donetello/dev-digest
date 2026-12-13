import type { CSSProperties } from "react";

export const s = {
  wrap: {
    borderRadius: 6,
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
  } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "8px 10px",
    background: "none",
    border: "none",
    color: "var(--text-primary)",
    cursor: "pointer",
    textAlign: "left",
    fontSize: 13,
  } satisfies CSSProperties,
  symbol: { fontWeight: 600, overflowWrap: "anywhere" } satisfies CSSProperties,
  count: {
    marginLeft: "auto",
    color: "var(--text-muted)",
    fontSize: 12.5,
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  body: { padding: "0 10px 10px 18px" } satisfies CSSProperties,
  /* The thin vertical tree guide runs down the left of the caller lines. */
  callers: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    margin: 0,
    padding: "2px 0 2px 12px",
    listStyle: "none",
    borderLeft: "1px solid var(--border-strong)",
  } satisfies CSSProperties,
  caller: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 13,
    color: "var(--text-secondary)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  chipRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  } satisfies CSSProperties,
} as const;
