import type { CSSProperties } from "react";

export const s = {
  // Many tabs scroll inside their row.
  tablist: {
    display: "flex",
    overflowX: "auto",
    padding: "0 28px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  tab: (chosen: boolean, color: string): CSSProperties => ({
    flexShrink: 0,
    padding: "12px 16px",
    border: "none",
    borderBottom: `2px solid ${chosen ? color : "transparent"}`,
    background: "transparent",
    color: chosen ? "var(--text-primary)" : "var(--text-secondary)",
    fontWeight: chosen ? 600 : 400,
    fontSize: 13.5,
    cursor: "pointer",
  }),
  panel: { maxWidth: 760, padding: "20px 28px" } satisfies CSSProperties,
  card: (color: string): CSSProperties => ({
    display: "flex",
    alignItems: "flex-start",
    gap: 14,
    padding: "14px 16px",
    marginBottom: 18,
    borderRadius: 9,
    borderStyle: "solid",
    borderWidth: "1px 1px 1px 3px",
    borderColor: `var(--border) var(--border) var(--border) ${color}`,
  }),
  cardText: { flex: 1, minWidth: 0 } satisfies CSSProperties,
  name: { margin: 0, fontSize: 14, fontWeight: 600 } satisfies CSSProperties,
  summary: {
    margin: "4px 0 0",
    fontSize: 13,
    color: "var(--text-secondary)",
    overflowWrap: "anywhere",
  } satisfies CSSProperties,
  cardSide: { display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 } satisfies CSSProperties,
  quiet: { fontSize: 12, fontWeight: 400, color: "var(--text-secondary)" } satisfies CSSProperties,
  textButton: {
    background: "none",
    border: "none",
    padding: "3px 0",
    fontSize: 12.5,
    color: "var(--accent-text)",
    cursor: "pointer",
  } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  also: { marginTop: 4, fontSize: 12, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
