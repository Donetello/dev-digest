import type { CSSProperties } from "react";

/** Co-located styles for the labelled skill form field. */
export const s = {
  field: { marginBottom: 18 } satisfies CSSProperties,
  label: { display: "block", fontSize: 13, fontWeight: 600, marginBottom: 7 } satisfies CSSProperties,
  required: { color: "var(--crit)" } satisfies CSSProperties,
  hint: { fontSize: 12, color: "var(--text-muted)", marginTop: 6 } satisfies CSSProperties,
  error: { fontSize: 12, color: "var(--crit)", marginTop: 6 } satisfies CSSProperties,
} as const;
