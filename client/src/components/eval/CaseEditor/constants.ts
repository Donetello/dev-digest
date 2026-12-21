/* CaseEditor/constants — shared by the editor, its dialog hooks and its sub-components. */
import type React from "react";

export const FOCUSABLE =
  'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const fieldStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  borderRadius: 7,
  border: "1px solid var(--border-strong)",
  background: "var(--bg-elevated)",
  color: "var(--text-primary)",
  fontSize: 14,
};
export const monoArea: React.CSSProperties = { ...fieldStyle, fontSize: 13, lineHeight: 1.5, resize: "vertical" };
export const labelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" };
export const errorStyle: React.CSSProperties = { fontSize: 13, color: "var(--text-primary)", marginTop: 6 };
