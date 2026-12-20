/* CaseFromFindingDialog/constants — shared by the dialog, its hooks and its sub-components. */
import type React from "react";

export const FOCUSABLE =
  'button:not([disabled]):not([aria-hidden="true"]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type Field = "name" | "lines";
export type Target = "new" | "existing";
export interface FormErrors {
  name?: string;
  lines?: string;
  general?: string;
}

export const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  borderRadius: 7,
  border: "1px solid var(--border-strong)",
  background: "var(--bg-elevated)",
  color: "var(--text-primary)",
  fontSize: 14,
};
export const labelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" };
export const errorStyle: React.CSSProperties = { fontSize: 13, color: "var(--text-primary)", marginTop: 6 };
