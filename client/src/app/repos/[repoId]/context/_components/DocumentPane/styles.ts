import type { CSSProperties } from "react";

/** Co-located styles for the document pane (right side of the Project Context page). */
export const s = {
  pane: { display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: 14,
    padding: "14px 24px",
    borderBottom: "1px solid var(--border)",
  } satisfies CSSProperties,
  path: { fontSize: 14, fontWeight: 700, overflowWrap: "anywhere" } satisfies CSSProperties,
  meta: { fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  body: { flex: 1, overflow: "auto", padding: "20px 24px 40px" } satisfies CSSProperties,
  message: { fontSize: 14, color: "var(--text-secondary)" } satisfies CSSProperties,
  skeletons: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
} as const;
