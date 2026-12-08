import type { CSSProperties } from "react";

/** Co-located styles for the Conventions page. */
export const s = {
  header: { padding: "24px 32px 10px", display: "flex", alignItems: "flex-start", gap: 12 } satisfies CSSProperties,
  title: { fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" } satisfies CSSProperties,
  subtitle: { fontSize: 13, color: "var(--text-secondary)", marginTop: 3 } satisfies CSSProperties,
  actions: { marginLeft: "auto", display: "flex", gap: 10, alignItems: "center" } satisfies CSSProperties,
  toolbar: { padding: "6px 32px 0", display: "flex", alignItems: "center", gap: 10 } satisfies CSSProperties,
  toolbarEnd: { marginLeft: "auto" } satisfies CSSProperties,
  counter: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  list: { padding: "14px 32px 44px", display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  scanNote: { margin: "8px 32px 0", fontSize: 13.5, color: "var(--text-secondary)" } satisfies CSSProperties,
  errorBox: {
    margin: "8px 32px 0",
    border: "1px solid var(--crit)",
    borderRadius: 10,
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
} as const;
