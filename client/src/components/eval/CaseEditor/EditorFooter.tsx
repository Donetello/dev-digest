/* EditorFooter — Run on save, the Save-to-run hint, and the Cancel / Run case / Save buttons. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import { errorStyle } from "./constants";

export function EditorFooter({
  hintId,
  generalError,
  runOnSave,
  showHint,
  runBlocked,
  runBusy,
  saveBlocked,
  saving,
  onRunOnSave,
  onCancel,
  onRun,
  onSave,
}: {
  hintId: string;
  generalError: string | undefined;
  runOnSave: boolean;
  showHint: boolean;
  runBlocked: boolean;
  runBusy: boolean;
  saveBlocked: boolean;
  saving: boolean;
  onRunOnSave: (on: boolean) => void;
  onCancel: () => void;
  onRun: () => void;
  onSave: () => void;
}) {
  const t = useTranslations("eval");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {generalError && (
        <div role="alert" style={{ ...errorStyle, marginTop: 0 }}>
          {generalError}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text-primary)" }}>
          <input type="checkbox" role="switch" checked={runOnSave} onChange={(e) => onRunOnSave(e.target.checked)} />
          {t("caseEditor.runOnSave")}
        </label>
        <div style={{ flex: 1 }} />
        {showHint && (
          <span id={hintId} style={{ fontSize: 13, color: "var(--text-secondary)" }}>
            {t("caseEditor.saveToRun")}
          </span>
        )}
        <Button kind="secondary" onClick={onCancel}>
          {t("caseEditor.cancel")}
        </Button>
        <Button
          kind="secondary"
          icon="Play"
          aria-disabled={runBlocked}
          aria-describedby={showHint ? hintId : undefined}
          style={runBlocked ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
          onClick={onRun}
        >
          {runBusy ? t("caseEditor.running") : t("caseEditor.runCase")}
        </Button>
        <Button
          kind="primary"
          aria-disabled={saveBlocked}
          style={saveBlocked ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
          onClick={onSave}
        >
          {saving ? t("caseEditor.saving") : t("caseEditor.save")}
        </Button>
      </div>
    </div>
  );
}
