import type { CSSProperties } from "react";

export const s = {
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 14,
    padding: "64px 24px",
  } satisfies CSSProperties,
  centerText: { margin: 0, fontSize: 16, fontWeight: 700 } satisfies CSSProperties,
  loading: { display: "flex", flexDirection: "column", gap: 14, padding: "24px 28px" } satisfies CSSProperties,
  skeletonColumns: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: 12,
  } satisfies CSSProperties,
  quiet: { fontSize: 13, color: "var(--text-secondary)" } satisfies CSSProperties,
  stale: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 28px",
    borderBottom: "1px solid var(--border)",
    fontSize: 13,
  } satisfies CSSProperties,
  // Read by screen readers only.
  hidden: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
    clipPath: "inset(50%)",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
} as const;
