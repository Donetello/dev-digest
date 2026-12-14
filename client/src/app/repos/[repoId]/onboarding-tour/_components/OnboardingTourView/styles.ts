import type { CSSProperties } from "react";

export const s = {
  page: { padding: "24px 32px 48px", maxWidth: 1180, width: "100%", margin: "0 auto" } satisfies CSSProperties,
  main: { minWidth: 0 } satisfies CSSProperties,
} as const;
