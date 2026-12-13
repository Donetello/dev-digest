import type { CSSProperties } from "react";

export const s = {
  card: { height: "100%" } satisfies CSSProperties,
  message: {
    fontSize: 13,
    color: "var(--text-secondary)",
    margin: 0,
  } satisfies CSSProperties,
  stats: {
    display: "flex",
    flexWrap: "wrap",
    gap: "6px 18px",
    marginBottom: 14,
    fontSize: 13,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  stat: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
  } satisfies CSSProperties,
  groups: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  } satisfies CSSProperties,
  degradedRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
    marginBottom: 14,
  } satisfies CSSProperties,
  degradedText: {
    fontSize: 12.5,
    color: "var(--text-secondary)",
    margin: 0,
    flex: "1 1 220px",
  } satisfies CSSProperties,
  timeout: {
    fontSize: 12.5,
    color: "var(--warn)",
    margin: "0 0 14px",
  } satisfies CSSProperties,
} as const;
