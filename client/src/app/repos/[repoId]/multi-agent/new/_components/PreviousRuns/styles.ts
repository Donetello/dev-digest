import type { CSSProperties } from "react";

export const s = {
  root: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    marginTop: 24,
  } satisfies CSSProperties,
  title: {
    margin: 0,
    fontSize: 13,
    fontWeight: 600,
  } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
  } satisfies CSSProperties,
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 32,
    fontSize: 12.5,
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  summary: {
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  muted: {
    margin: 0,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  link: {
    flexShrink: 0,
    textDecoration: "underline",
  } satisfies CSSProperties,
} as const;
