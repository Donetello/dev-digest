import type { CSSProperties } from "react";

export const s = {
  root: {
    position: "relative",
  } satisfies CSSProperties,
  field: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "0 10px",
    border: "1px solid var(--border-strong)",
    borderRadius: 7,
    background: "var(--bg-surface)",
  } satisfies CSSProperties,
  // No `outline: none`: the focus stays visible.
  input: {
    flex: 1,
    minWidth: 0,
    padding: "9px 0",
    border: "none",
    background: "transparent",
    color: "var(--text-primary)",
    fontSize: 13.5,
  } satisfies CSSProperties,
  panel: {
    position: "absolute",
    top: "calc(100% + 4px)",
    left: 0,
    right: 0,
    zIndex: 40,
    padding: 4,
    background: "var(--bg-elevated)",
    border: "1px solid var(--border-strong)",
    borderRadius: 9,
    boxShadow: "var(--shadow-modal)",
  } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    maxHeight: 260,
    overflowY: "auto",
  } satisfies CSSProperties,
  option: (active: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "center",
    gap: 10,
    minHeight: 32,
    padding: "4px 8px",
    borderRadius: 6,
    fontSize: 13.5,
    cursor: "pointer",
    background: active ? "var(--bg-hover)" : "transparent",
    boxShadow: active ? "inset 2px 0 0 var(--accent)" : "none",
  }),
  optionText: {
    flex: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  state: {
    fontSize: 12,
    color: "var(--text-secondary)",
    flexShrink: 0,
  } satisfies CSSProperties,
  noMatch: {
    padding: "8px",
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
} as const;
