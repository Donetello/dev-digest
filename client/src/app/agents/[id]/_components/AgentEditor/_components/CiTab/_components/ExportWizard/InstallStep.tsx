/* InstallStep — open a PR or download a zip; after success, the PR link and what to do next. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, type IconName } from "@devdigest/ui";
import type { CiPreview } from "@devdigest/shared";
import type { ExportWizardState, InstallAction } from "./useExportWizard";

export function InstallStep({ wizard, preview }: { wizard: ExportWizardState; preview: CiPreview }) {
  const t = useTranslations("ci");
  const result = wizard.exporter.data;

  if (result) {
    const steps = result.pr_url
      ? [t("exportWizard.next.review"), t("exportWizard.next.secret"), t("exportWizard.next.merge"), t("exportWizard.next.fork")]
      : [t("exportWizard.next.addFiles"), t("exportWizard.next.secret"), t("exportWizard.next.merge"), t("exportWizard.next.fork")];
    return (
      <div role="status" style={{ display: "grid", gap: 12, fontSize: 13 }}>
        {result.pr_url ? (
          <a href={result.pr_url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-text)", fontSize: 14, fontWeight: 600 }}>
            {t("exportWizard.openPr")}
          </a>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 600 }}>{t("exportWizard.zipDone", { name: result.zip_name ?? "" })}</div>
        )}
        <ol style={{ margin: 0, paddingLeft: 20, listStyle: "decimal", display: "grid", gap: 6 }}>
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
    );
  }

  const options: { value: InstallAction; icon: IconName; title: string; body: string }[] = [
    {
      value: "open_pr",
      icon: "GitPullRequest",
      title: t("exportWizard.installCardTitle"),
      // The generated files plus the runner bundle.
      body: t("exportWizard.installCardBody", { repo: preview.repo, count: preview.files.length + 1 }),
    },
    { value: "zip", icon: "Copy", title: t("exportWizard.zipTitle"), body: t("exportWizard.zipBody") },
  ];
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {options.map((option) => {
        const on = wizard.action === option.value;
        const I = Icon[option.icon];
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => wizard.pickAction(option.value)}
            style={{
              textAlign: "left",
              padding: 16,
              borderRadius: 10,
              cursor: "pointer",
              color: "var(--text-primary)",
              border: "1.5px solid " + (on ? "var(--accent)" : "var(--border-strong)"),
              background: on ? "var(--accent-bg)" : "var(--bg-surface)",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <I size={16} />
              <span style={{ fontSize: 14, fontWeight: 600 }}>{option.title}</span>
              {option.value === "open_pr" && (
                <Badge color="var(--accent-text)" bg="var(--bg-elevated)" style={{ marginLeft: "auto" }}>
                  {t("exportWizard.recommended")}
                </Badge>
              )}
            </span>
            <span style={{ display: "block", fontSize: 12.5, color: "var(--text-secondary)", marginTop: 8 }}>{option.body}</span>
          </button>
        );
      })}
    </div>
  );
}
