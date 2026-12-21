/* TrialsPicker — how many trials each case runs (a radio group of the allowed counts). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EVAL_LIMITS } from "@devdigest/shared";

const OPTIONS = Array.from(
  { length: EVAL_LIMITS.maxTrials - EVAL_LIMITS.minTrials + 1 },
  (_, i) => EVAL_LIMITS.minTrials + i,
);

export function TrialsPicker({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number;
  onChange: (trials: number) => void;
}) {
  const t = useTranslations("eval");
  return (
    <fieldset role="radiogroup" style={{ border: "none", margin: 0, padding: 0 }}>
      <legend style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", padding: 0, marginBottom: 8 }}>
        {t("runDialog.trialsLabel")}
      </legend>
      <div style={{ display: "flex", gap: 18 }}>
        {OPTIONS.map((n) => (
          <label key={n} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <input type="radio" name={name} checked={value === n} onChange={() => onChange(n)} />
            {t("runDialog.trialsOption", { count: n })}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
