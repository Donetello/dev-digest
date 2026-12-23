/* TargetStep — the CI target (GitHub Actions only) and the repository to export to. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, SelectInput } from "@devdigest/ui";
import type { ExportWizardState } from "./useExportWizard";

export function TargetStep({ wizard }: { wizard: ExportWizardState }) {
  const t = useTranslations("ci");
  const { repos, repo, supported } = wizard;
  const options = [
    { value: "", label: t("exportWizard.repoSelect") },
    ...(repos.data ?? []).map((r) => ({ value: r.id, label: r.full_name })),
  ];
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ padding: 16, borderRadius: 10, border: "1.5px solid var(--accent)", background: "var(--bg-surface)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Icon.Workflow size={18} style={{ color: "var(--accent)" }} />
          <span style={{ fontSize: 14, fontWeight: 600 }}>{t("exportWizard.targets.gha")}</span>
          <Badge color="var(--accent-text)" bg="var(--accent-bg)" style={{ marginLeft: "auto" }}>
            {t("exportWizard.recommended")}
          </Badge>
        </div>
        <p style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 8 }}>{t("exportWizard.targets.ghaDesc")}</p>
      </div>

      <label style={{ display: "grid", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>{t("exportWizard.repoLabel")}</span>
        <SelectInput value={repo?.id ?? ""} options={options} onChange={wizard.pickRepo} />
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          {repos.data && repos.data.length === 0 ? t("ciTab.noRepo") : t("exportWizard.repoHint")}
        </span>
      </label>

      {!supported && (
        <div role="status" style={{ fontSize: 13, color: "var(--text-primary)" }}>
          {t("exportWizard.unsupportedProvider")}
        </div>
      )}
    </div>
  );
}
