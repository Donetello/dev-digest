import type { CSSProperties } from "react";

/** Inline style that also sets CSS custom properties (`--name`). */
export type WithCssVars = CSSProperties & Record<`--${string}`, string>;

export const s = {
  loading: {
    padding: "28px 32px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
    maxWidth: 1080,
    margin: "0 auto",
  } satisfies CSSProperties,
  content: {
    padding: "24px 32px 44px",
    display: "flex",
    flexDirection: "column",
    gap: 24,
    maxWidth: 1080,
    margin: "0 auto",
  } satisfies CSSProperties,
} as const;
