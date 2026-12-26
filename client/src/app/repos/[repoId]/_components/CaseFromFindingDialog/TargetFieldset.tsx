/* TargetFieldset — where the expectation goes: a new case (with its name) or an existing case of the agent. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { formatDay } from "@/lib/format-date";
import { errorStyle, inputStyle, labelStyle } from "./constants";
import type { FromFindingForm } from "./useFromFindingForm";

export function TargetFieldset({
  titleId,
  form,
  nameError,
  nameRef,
  onNameChange,
}: {
  titleId: string;
  form: FromFindingForm;
  nameError: string | undefined;
  nameRef: React.RefObject<HTMLInputElement | null>;
  onNameChange: (value: string) => void;
}) {
  const t = useTranslations("eval");
  const { target, setTarget, existingCases, existing, useExisting } = form;
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
      <legend style={{ ...labelStyle, padding: 0, marginBottom: 6 }}>{t("fromFinding.target")}</legend>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <input type="radio" name={`${titleId}-target`} checked={target === "new"} onChange={() => setTarget("new")} />
          {t("fromFinding.newCase")}
        </label>
        {target === "new" && (
          <div style={{ flex: 1, minWidth: 220 }}>
            <input
              ref={nameRef}
              aria-label={t("fromFinding.nameLabel")}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? `${titleId}-name-error` : undefined}
              value={form.name}
              onChange={(e) => onNameChange(e.target.value)}
              style={inputStyle}
            />
            {nameError && (
              <div id={`${titleId}-name-error`} role="alert" style={errorStyle}>
                {nameError}
              </div>
            )}
          </div>
        )}
      </div>
      {existingCases.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <input
              type="radio"
              name={`${titleId}-target`}
              checked={target === "existing"}
              onChange={() => setTarget("existing")}
            />
            {t("fromFinding.existingCase")}
          </label>
          {target === "existing" && (
            <select
              aria-label={t("fromFinding.existingLabel")}
              value={existing?.id ?? ""}
              onChange={(e) => form.setExisting(e.target.value)}
              style={{ ...inputStyle, width: "auto", minWidth: 220 }}
            >
              {existingCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {useExisting && (
        <div style={{ color: "var(--text-secondary)" }}>
          {t("fromFinding.keepsDiff", { date: formatDay(useExisting.updated_at) })}
        </div>
      )}
    </fieldset>
  );
}
