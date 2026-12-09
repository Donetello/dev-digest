/* SkillField — a labelled form field shared by ConfigTab and ImportSkillModal. */
import React from "react";
import { s } from "./styles";

/** A labelled field. The error (else the hint) sits in `{id}-message`, which the
    control names with aria-describedby, so screen readers read it with the field. */
export function SkillField({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: React.ReactNode;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div style={s.field}>
      {/* The star sits outside <label> so the field's accessible name stays the plain label. */}
      <div style={s.label}>
        <label htmlFor={id}>{label}</label>
        {required && (
          <span aria-hidden style={s.required}>
            {" *"}
          </span>
        )}
      </div>
      {children}
      {error ? (
        <div id={`${id}-message`} role="alert" style={s.error}>
          {error}
        </div>
      ) : (
        hint && (
          <div id={`${id}-message`} style={s.hint}>
            {hint}
          </div>
        )
      )}
    </div>
  );
}
