/* NameField — the required case name with its inline error. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { errorStyle, fieldStyle, labelStyle } from "./constants";

export function NameField({
  titleId,
  value,
  error,
  inputRef,
  onChange,
}: {
  titleId: string;
  value: string;
  error: string | undefined;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("eval");
  const errorId = `${titleId}-name-error`;
  return (
    <div>
      <label htmlFor={`${titleId}-name`} style={labelStyle}>
        {t("caseEditor.nameLabel")}
        <span aria-hidden="true" style={{ color: "var(--crit)", marginLeft: 4 }}>
          *
        </span>
      </label>
      <input
        id={`${titleId}-name`}
        ref={inputRef}
        value={value}
        placeholder={t("caseEditor.namePlaceholder")}
        aria-required="true"
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...fieldStyle, marginTop: 8 }}
      />
      {error && (
        <div id={errorId} role="alert" style={errorStyle}>
          {error}
        </div>
      )}
    </div>
  );
}
