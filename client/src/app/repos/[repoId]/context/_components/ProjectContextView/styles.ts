import type { CSSProperties } from "react";

/** Co-located styles for the Project Context page. */
export const s = {
  layout: {
    display: "grid",
    gridTemplateColumns: "340px minmax(0, 1fr)",
    height: "100%",
    minHeight: 0,
  } satisfies CSSProperties,
  right: { display: "flex", flexDirection: "column", alignItems: "center", minWidth: 0 } satisfies CSSProperties,
  empty: { width: "100%" } satisfies CSSProperties,
  action: { marginTop: -24, paddingBottom: 40 } satisfies CSSProperties,
} as const;
