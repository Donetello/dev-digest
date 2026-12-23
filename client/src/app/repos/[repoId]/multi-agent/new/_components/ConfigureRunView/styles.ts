import type { CSSProperties } from "react";

/** The content of a step starts under its title: the number (24) plus the gap (10). */
const STEP_INDENT = 34;

export const s = {
  page: {
    maxWidth: 730,
    margin: "0 auto",
    padding: "32px 24px 48px",
  } satisfies CSSProperties,
  h1: {
    margin: 0,
    fontSize: 22,
    fontWeight: 700,
    letterSpacing: "-0.02em",
  } satisfies CSSProperties,
  intro: {
    margin: "8px 0 0",
    fontSize: 14,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  step: {
    marginTop: 28,
  } satisfies CSSProperties,
  stepHead: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  } satisfies CSSProperties,
  stepNumber: (muted: boolean): CSSProperties => ({
    display: "grid",
    placeItems: "center",
    width: 24,
    height: 24,
    borderRadius: 99,
    fontSize: 12,
    fontWeight: 700,
    border: `1px solid ${muted ? "var(--border)" : "var(--accent)"}`,
    color: muted ? "var(--text-secondary)" : "var(--text-primary)",
  }),
  stepTitle: (muted: boolean): CSSProperties => ({
    margin: 0,
    flex: 1,
    fontSize: 15,
    fontWeight: 600,
    color: muted ? "var(--text-secondary)" : "var(--text-primary)",
  }),
  stepBody: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
    marginLeft: STEP_INDENT,
  } satisfies CSSProperties,
  textButton: {
    background: "none",
    border: "none",
    padding: "4px 0",
    fontSize: 13,
    color: "var(--accent-text)",
    textDecoration: "underline",
    cursor: "pointer",
  } satisfies CSSProperties,
  row: (checked: boolean): CSSProperties => ({
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "10px 12px",
    borderRadius: 8,
    border: `1px solid ${checked ? "var(--accent)" : "var(--border)"}`,
    cursor: "pointer",
  }),
  rowText: {
    flex: 1,
    minWidth: 0,
    display: "flex",
    flexDirection: "column",
    gap: 3,
  } satisfies CSSProperties,
  rowHead: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13.5,
    fontWeight: 600,
  } satisfies CSSProperties,
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  } satisfies CSSProperties,
  muted: {
    fontSize: 12.5,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  estimate: {
    marginLeft: "auto",
    flexShrink: 0,
    fontSize: 12,
    fontWeight: 400,
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  runRow: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 6,
  } satisfies CSSProperties,
  block: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 8,
    fontSize: 13.5,
  } satisfies CSSProperties,
} as const;
