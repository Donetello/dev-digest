/* PreviewStep — the files an export creates; the workflow is editable, the runner is listed by size and hash. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Textarea } from "@devdigest/ui";
import type { CiPreview } from "@devdigest/shared";
import type { ExportWizardState } from "./useExportWizard";

export function PreviewStep({ wizard, preview }: { wizard: ExportWizardState; preview: CiPreview }) {
  const t = useTranslations("ci");
  const [picked, setPicked] = React.useState<string | null>(null);
  const file = preview.files.find((f) => f.path === picked) ?? wizard.workflow ?? preview.files[0];
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "240px 1fr", height: 340, border: "1px solid var(--border)", borderRadius: 9, overflow: "hidden" }}>
        <div style={{ borderRight: "1px solid var(--border)", padding: 10, background: "var(--bg-surface)", overflow: "auto" }}>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: "var(--text-secondary)", letterSpacing: "0.05em", padding: "2px 8px 8px" }}>
            {t("exportWizard.filesToCreate")}
          </div>
          {preview.files.map((f) => (
            <button
              key={f.path}
              type="button"
              className="mono"
              aria-pressed={f.path === file?.path}
              onClick={() => setPicked(f.path)}
              style={{
                display: "block",
                width: "100%",
                textAlign: "left",
                padding: "5px 8px",
                border: "none",
                borderRadius: 5,
                fontSize: 12,
                wordBreak: "break-all",
                cursor: "pointer",
                background: f.path === file?.path ? "var(--accent-bg)" : "transparent",
                color: f.path === file?.path ? "var(--accent-text)" : "var(--text-secondary)",
              }}
            >
              {f.path}
            </button>
          ))}
          <div className="mono" style={{ padding: "8px 8px 0", fontSize: 11.5, color: "var(--text-secondary)", wordBreak: "break-all" }}>
            {preview.runner.path}
            <div>
              {t("exportWizard.runnerInfo", {
                size: Math.ceil(preview.runner.size_bytes / 1024),
                sha: preview.runner.sha256.slice(0, 12),
              })}
            </div>
          </div>
        </div>
        {file && (
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderBottom: "1px solid var(--border)" }}>
              <span className="mono" style={{ fontSize: 12, flex: 1 }}>{file.path}</span>
              {file.editable && <Badge icon="Edit">{t("exportWizard.editable")}</Badge>}
            </div>
            {file.editable ? (
              // The textarea fills the box and is the only thing that scrolls.
              <label style={{ flex: 1, minHeight: 0, display: "grid", gridTemplateRows: "minmax(0, 1fr)", alignItems: "stretch", padding: 8 }}>
                <span className="sr-only">{file.path}</span>
                <Textarea mono rows={14} value={wizard.yaml ?? file.contents} onChange={wizard.editWorkflow} />
              </label>
            ) : (
              <pre className="mono" style={{ margin: 0, padding: 14, fontSize: 11.5, lineHeight: 1.6, overflow: "auto", flex: 1, background: "var(--code-bg)" }}>
                {file.contents}
              </pre>
            )}
          </div>
        )}
      </div>
      <p style={{ fontSize: 12, color: "var(--text-secondary)" }}>{t("exportWizard.notCarried")}</p>
    </div>
  );
}
