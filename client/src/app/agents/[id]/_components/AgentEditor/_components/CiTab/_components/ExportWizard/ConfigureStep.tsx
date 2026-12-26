/* ConfigureStep — workflow triggers, the secrets the workflow expects and how results are posted.
   A hand-edited workflow locks the choices until the edits are reset. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Icon } from "@devdigest/ui";
import type { CiPostAs, CiPreview, CiTrigger } from "@devdigest/shared";
import type { ExportWizardState } from "./useExportWizard";

const TRIGGERS: readonly CiTrigger[] = ["opened", "synchronize", "reopened"];
const POST_AS: readonly { value: CiPostAs; labelKey: string }[] = [
  { value: "github_review", labelKey: "githubReview" },
  { value: "pr_comment", labelKey: "prComment" },
  { value: "none", labelKey: "none" },
];
const SECRET_BG = { set: "var(--ok-bg)", not_set: "var(--warn-bg)", unknown: "var(--bg-hover)" } as const;

const fieldset: React.CSSProperties = { border: "none", padding: 0, margin: 0, minWidth: 0 };
const legend: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 };
const secretRow: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", background: "var(--bg-surface)" };

export function ConfigureStep({ wizard, preview }: { wizard: ExportWizardState; preview: CiPreview }) {
  const t = useTranslations("ci");
  const settings = wizard.settings ?? preview.settings;

  function toggle(trigger: CiTrigger) {
    const triggers = TRIGGERS.filter((x) => (x === trigger) !== settings.triggers.includes(x));
    if (triggers.length > 0) wizard.changeSettings({ ...settings, triggers });
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {wizard.edited && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 13 }}>
          <span style={{ flex: 1 }}>{t("exportWizard.editedNote")}</span>
          <Button size="sm" onClick={wizard.resetWorkflow}>{t("exportWizard.resetEdits")}</Button>
        </div>
      )}

      <fieldset disabled={wizard.edited} style={{ ...fieldset, opacity: wizard.edited ? 0.6 : 1 }}>
        <legend style={legend}>{t("exportWizard.triggerLabel")}</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {TRIGGERS.map((trigger) => {
            const on = settings.triggers.includes(trigger);
            return (
              <button
                key={trigger}
                type="button"
                className="mono"
                aria-pressed={on}
                onClick={() => toggle(trigger)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "5px 12px",
                  borderRadius: 6,
                  fontSize: 12.5,
                  cursor: "pointer",
                  border: "1px solid " + (on ? "var(--accent)" : "var(--border)"),
                  background: on ? "var(--accent-bg)" : "transparent",
                  color: on ? "var(--accent-text)" : "var(--text-secondary)",
                }}
              >
                {on && <Icon.Check size={13} />}
                pull_request:{trigger}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <div style={legend}>{t("exportWizard.secretsLabel")}</div>
        <div style={{ border: "1px solid var(--border)", borderRadius: 7, overflow: "hidden" }}>
          <div style={{ ...secretRow, borderBottom: "1px solid var(--border)" }}>
            <span className="mono" style={{ fontSize: 12, fontWeight: 600, flex: 1 }}>OPENROUTER_API_KEY</span>
            <Badge color="var(--text-primary)" bg={SECRET_BG[preview.secret_status]} dot>
              {t(`exportWizard.secretStatus.${preview.secret_status}`)}
            </Badge>
          </div>
          <div style={secretRow}>
            <span className="mono" style={{ fontSize: 12, fontWeight: 600, flex: 1 }}>GITHUB_TOKEN</span>
            <Badge color="var(--text-primary)" bg="var(--ok-bg)" dot>{t("exportWizard.secretStatus.ready")}</Badge>
          </div>
        </div>
        <p style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 8 }}>
          {t("exportWizard.secretNote", { key: "OPENROUTER_API_KEY" })}{" "}
          <a href={preview.secrets_url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-text)" }}>
            {t("exportWizard.secretsLink")}
          </a>
        </p>
      </div>

      <fieldset disabled={wizard.edited} style={{ ...fieldset, opacity: wizard.edited ? 0.6 : 1 }}>
        <legend style={legend}>{t("exportWizard.postResultsLabel")}</legend>
        <div style={{ display: "grid", gap: 7 }}>
          {POST_AS.map((option) => (
            <label key={option.value} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13, cursor: "pointer" }}>
              <input
                type="radio"
                name="ci-post-as"
                checked={settings.post_as === option.value}
                onChange={() => wizard.changeSettings({ ...settings, post_as: option.value })}
              />
              {t(`exportWizard.postAs.${option.labelKey}`)}
              {option.value === "github_review" && (
                <Badge color="var(--accent-text)" bg="var(--accent-bg)">{t("exportWizard.recommended")}</Badge>
              )}
            </label>
          ))}
        </div>
      </fieldset>

      <ul style={{ margin: 0, paddingLeft: 18, listStyle: "disc", display: "grid", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
        <li>{t("exportWizard.noteGate")}</li>
        <li>{t("exportWizard.noteOwners")}</li>
        <li>{t("exportWizard.noteForks")}</li>
      </ul>
    </div>
  );
}
