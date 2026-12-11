import type { CSSProperties } from "react";

/* Values follow the design mockup of the Intent block (quote, two scope columns) and of its
   accordion row ("Prior PRs touching these files"), which the Sources row reuses. */

const scopeHeader = {
  display: "flex",
  alignItems: "center",
  gap: 5,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  marginBottom: 7,
} satisfies CSSProperties;

const scopeItem = {
  display: "flex",
  gap: 7,
  fontSize: 12.5,
  lineHeight: 1.45,
} satisfies CSSProperties;

const toggle = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  width: "100%",
  padding: "9px 12px",
  border: "none",
  background: "transparent",
  color: "var(--text-primary)",
  cursor: "pointer",
  textAlign: "left",
} satisfies CSSProperties;

const chevron = {
  marginLeft: "auto",
  color: "var(--text-muted)",
  transition: "transform .15s",
} satisfies CSSProperties;

export const s = {
  headRight: { display: "flex", alignItems: "center", gap: 8 } satisfies CSSProperties,
  quote: {
    fontSize: 14,
    lineHeight: 1.5,
    fontStyle: "italic",
    color: "var(--text-primary)",
    margin: "0 0 14px",
    textWrap: "pretty",
  } satisfies CSSProperties,
  columns: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 18,
  } satisfies CSSProperties,
  inHeader: { ...scopeHeader, color: "var(--ok)" } satisfies CSSProperties,
  outHeader: { ...scopeHeader, color: "var(--text-muted)" } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 5,
  } satisfies CSSProperties,
  inItem: { ...scopeItem, color: "var(--text-secondary)" } satisfies CSSProperties,
  outItem: { ...scopeItem, color: "var(--text-muted)" } satisfies CSSProperties,
  inBullet: { color: "var(--ok)", marginTop: 1 } satisfies CSSProperties,
  outBullet: { color: "var(--text-muted)", marginTop: 1 } satisfies CSSProperties,
  divider: { height: 1, background: "var(--border)", margin: "16px 0" } satisfies CSSProperties,
  derivation: {
    border: "1px solid var(--border)",
    borderRadius: 7,
    overflow: "hidden",
  } satisfies CSSProperties,
  toggle,
  toggleOpen: { ...toggle, background: "var(--bg-surface)" } satisfies CSSProperties,
  toggleIcon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  toggleLabel: { fontSize: 12.5, fontWeight: 600 } satisfies CSSProperties,
  chevron,
  chevronOpen: { ...chevron, transform: "rotate(180deg)" } satisfies CSSProperties,
  panel: {
    borderTop: "1px solid var(--border)",
    padding: "10px 12px",
  } satisfies CSSProperties,
  sourceRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    fontSize: 12.5,
    lineHeight: 1.6,
    color: "var(--text-secondary)",
    wordBreak: "break-all",
  } satisfies CSSProperties,
  sourceKind: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  sourceStatus: { fontSize: 11.5, flexShrink: 0 } satisfies CSSProperties,
  footer: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 10,
    fontSize: 11.5,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
} as const;
