import type { CSSProperties } from "react";

/** Co-located styles for FindingsFilterBar (design findings.jsx FindingsPanel toolbar). */
export const s = {
  bar: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
    flexWrap: "wrap",
  } satisfies CSSProperties,
  divider: { width: 1, height: 18, background: "var(--border)", margin: "0 2px" } satisfies CSSProperties,
  toggleGroup: {
    marginLeft: "auto",
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
} as const;
