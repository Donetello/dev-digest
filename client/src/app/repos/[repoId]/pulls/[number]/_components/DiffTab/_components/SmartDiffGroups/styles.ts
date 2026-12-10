import type { CSSProperties } from "react";

export const s = {
  list: { display: "flex", flexDirection: "column", gap: 14 } satisfies CSSProperties,
  group: { display: "flex", flexDirection: "column", gap: 10 } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "8px 4px",
    border: "none",
    background: "var(--bg-primary)",
    color: "var(--text-primary)",
    fontSize: 13,
    textAlign: "left",
    cursor: "pointer",
    // Stays under the PR header (zIndex 5), whose height PrDetailView publishes as --pr-header-h.
    position: "sticky",
    top: "var(--pr-header-h, 0px)",
    zIndex: 4,
  } satisfies CSSProperties,
  square: (color: string): CSSProperties => ({
    width: 10,
    height: 10,
    borderRadius: 2,
    background: color,
    flexShrink: 0,
  }),
  label: { fontWeight: 700 } satisfies CSSProperties,
  description: {
    flex: 1,
    minWidth: 0,
    color: "var(--text-muted)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  findingCount: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    color: "var(--crit)",
    fontWeight: 600,
  } satisfies CSSProperties,
  filesCount: { color: "var(--text-muted)", fontSize: 12 } satisfies CSSProperties,
} as const;

/** Chevron rotates 90deg when the group is open. */
export function chevronFor(open: boolean): CSSProperties {
  return {
    color: "var(--text-muted)",
    transform: open ? "rotate(90deg)" : "none",
    transition: "transform .12s",
    flexShrink: 0,
  };
}
