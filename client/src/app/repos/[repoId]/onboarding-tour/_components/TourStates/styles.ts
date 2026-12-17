import type { CSSProperties } from "react";

export const s = {
  loading: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  running: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: 8,
    padding: "60px 28px",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  title: { fontSize: 15, fontWeight: 600, color: "var(--text-primary)" } satisfies CSSProperties,
  body: { fontSize: 14, maxWidth: 340, lineHeight: 1.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  action: { textAlign: "center", marginTop: -36, paddingBottom: 40 } satisfies CSSProperties,
} as const;
