/* ExpectationFieldset — the expectation the finding becomes: kind, file, line range and the finding's facts. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalExpectationInput, EvalExpectationKind } from "@devdigest/shared";
import { errorStyle, inputStyle, labelStyle } from "./constants";
import type { FromFindingForm } from "./useFromFindingForm";

export function ExpectationFieldset({
  titleId,
  form,
  expectation,
  linesError,
  startRef,
  onLinesChange,
}: {
  titleId: string;
  form: FromFindingForm;
  expectation: EvalExpectationInput;
  linesError: string | undefined;
  startRef: React.RefObject<HTMLInputElement | null>;
  /** Called after any of the line fields changed (clears the error). */
  onLinesChange: () => void;
}) {
  const t = useTranslations("eval");
  const { kind } = form;
  const errorId = `${titleId}-lines-error`;
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
      <legend style={{ ...labelStyle, padding: 0, marginBottom: 6 }}>{t("fromFinding.expectation")}</legend>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={labelStyle}>{t("fromFinding.kindLabel")}</span>
          <select
            value={kind}
            onChange={(e) => form.setKind(e.target.value as EvalExpectationKind)}
            style={{ ...inputStyle, width: "auto" }}
          >
            <option value="must_find">{t("fromFinding.kind.must_find")}</option>
            <option value="must_not_flag">{t("fromFinding.kind.must_not_flag")}</option>
          </select>
        </label>
        <div style={{ display: "grid", gap: 4 }}>
          <span style={labelStyle}>{t("fromFinding.fileLabel")}</span>
          <span className="mono">{expectation.file}</span>
        </div>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={labelStyle}>{t("fromFinding.startLabel")}</span>
          <input
            ref={startRef}
            type="number"
            min={1}
            value={form.startText}
            aria-invalid={!!linesError}
            aria-describedby={linesError ? errorId : undefined}
            onChange={(e) => {
              form.setStart(e.target.value);
              onLinesChange();
            }}
            style={{ ...inputStyle, width: 90 }}
          />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={labelStyle}>{t("fromFinding.endLabel")}</span>
          <input
            type="number"
            min={1}
            value={form.endText}
            aria-invalid={!!linesError}
            aria-describedby={linesError ? errorId : undefined}
            onChange={(e) => {
              form.setEnd(e.target.value);
              onLinesChange();
            }}
            style={{ ...inputStyle, width: 90 }}
          />
        </label>
      </div>
      {linesError && (
        <div id={errorId} role="alert" style={errorStyle}>
          {linesError}
        </div>
      )}
      <div style={{ color: "var(--text-secondary)" }}>{t(`fromFinding.kindHelp.${kind}`)}</div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {expectation.severity && (
          <span>
            <span style={labelStyle}>{t("fromFinding.severityLabel")}</span> {expectation.severity}
          </span>
        )}
        {expectation.category && (
          <span>
            <span style={labelStyle}>{t("fromFinding.categoryLabel")}</span> {expectation.category}
          </span>
        )}
        {expectation.title && (
          <span>
            <span style={labelStyle}>{t("fromFinding.titleLabel")}</span> {expectation.title}
          </span>
        )}
      </div>
    </fieldset>
  );
}
