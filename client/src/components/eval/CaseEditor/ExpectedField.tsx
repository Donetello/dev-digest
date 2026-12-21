/* ExpectedField — the Expected output JSON textarea with its validity mark and inline error. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { errorStyle, labelStyle, monoArea } from "./constants";

export function ExpectedField({
  titleId,
  value,
  valid,
  error,
  inputRef,
  onChange,
  onAddSkeleton,
}: {
  titleId: string;
  value: string;
  valid: boolean;
  error: string | undefined;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  onAddSkeleton: () => void;
}) {
  const t = useTranslations("eval");
  const errorId = `${titleId}-expected-error`;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <label htmlFor={`${titleId}-expected`} style={labelStyle}>
          {t("caseEditor.expectedOutput")}
        </label>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
          {valid ? `✓ ${t("caseEditor.validJson")}` : `✕ ${t("caseEditor.invalidJson")}`}
        </span>
        <div style={{ flex: 1 }} />
        <Button kind="ghost" size="sm" onClick={onAddSkeleton}>
          {t("caseEditor.addSkeleton")}
        </Button>
      </div>
      <textarea
        id={`${titleId}-expected`}
        ref={inputRef}
        className="mono"
        rows={8}
        value={value}
        spellCheck={false}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...monoArea, marginTop: 8 }}
      />
      {error && (
        <div id={errorId} role="alert" style={errorStyle}>
          {error}
        </div>
      )}
    </div>
  );
}
