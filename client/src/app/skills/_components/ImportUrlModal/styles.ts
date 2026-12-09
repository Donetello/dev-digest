import type { CSSProperties } from "react";

/** Co-located styles for the import-by-URL modal. */
export const s = {
  form: { display: "flex", flexDirection: "column", gap: 12 } satisfies CSSProperties,
  input: {
    width: "100%",
    padding: "10px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
    color: "var(--text-primary)",
    fontSize: 13.5,
  } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 8 } satisfies CSSProperties,
};
