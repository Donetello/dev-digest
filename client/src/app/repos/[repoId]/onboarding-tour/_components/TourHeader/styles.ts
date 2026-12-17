import type { CSSProperties } from "react";

export const s = {
  header: { display: "flex", flexDirection: "column", gap: 6, marginBottom: 16 } satisfies CSSProperties,
  title: { margin: 0, fontSize: 22, fontWeight: 700, color: "var(--text-primary)", overflowWrap: "anywhere" } satisfies CSSProperties,
  name: { color: "var(--accent-text)" } satisfies CSSProperties,
  line: { margin: 0, fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  actions: { display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", marginTop: 8 } satisfies CSSProperties,
  action: { display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" } satisfies CSSProperties,
  note: { fontSize: 12.5, color: "var(--text-secondary)" } satisfies CSSProperties,
} as const;
