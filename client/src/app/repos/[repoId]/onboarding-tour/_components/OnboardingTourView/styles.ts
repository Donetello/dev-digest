import type { CSSProperties } from "react";

export const s = {
  page: { padding: "24px 32px 48px", maxWidth: 1180, width: "100%", margin: "0 auto" } satisfies CSSProperties,
  main: { minWidth: 0 } satisfies CSSProperties,
  // Only for a screen reader.
  announcer: {
    position: "absolute",
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: "hidden",
    clip: "rect(0, 0, 0, 0)",
    whiteSpace: "nowrap",
    border: 0,
  } satisfies CSSProperties,
} as const;
