/* BriefRisks — "Risk areas": one box per risk (ui.md section 2). The left control opens the first file, the
   right one opens the explanation under the row; one explanation is open at a time. Text only, no links. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "@devdigest/ui";
import type { BriefRisk, BriefRiskKind, RiskSeverity } from "@devdigest/shared";
import type { OpenBriefFile } from "./types";
import { s } from "./styles";

const KIND_ICON: Record<BriefRiskKind, IconName> = {
  security: "Shield",
  db_migration: "Database",
  breaking_api: "AlertOctagon",
  perf: "Zap",
  deps: "Boxes",
  other: "AlertTriangle",
};

const SEVERITY_COLOR: Record<RiskSeverity, string> = {
  high: "var(--crit)",
  medium: "var(--warn)",
  low: "var(--text-secondary)",
};

interface BriefRisksProps {
  risks: BriefRisk[];
  /** Index of the risk whose explanation is open, or null. */
  openRisk: number | null;
  onToggleRisk: (next: number | null) => void;
  onOpenFile: OpenBriefFile;
}

function fileTarget(path: string, key: string) {
  return { path, line: null, key };
}

export function BriefRisks({ risks, openRisk, onToggleRisk, onOpenFile }: BriefRisksProps) {
  const t = useTranslations("brief");
  const open = openRisk !== null ? risks[openRisk] : undefined;
  return (
    <section style={s.section} aria-labelledby="brief-risks-title">
      <h3 id="brief-risks-title" style={s.sectionTitle}>
        <Icon.AlertTriangle size={14} aria-hidden="true" />
        <span>{t("risks.title")}</span>
      </h3>
      {risks.length === 0 ? (
        <p style={s.message}>{t("risks.none")}</p>
      ) : (
        <>
          <div style={s.riskRow}>
            {risks.map((risk, i) => {
              const KindIcon = Icon[KIND_ICON[risk.kind]];
              const isOpen = openRisk === i;
              const first = risk.files[0] ?? "";
              return (
                <div key={i} style={s.riskBox}>
                  <button
                    type="button"
                    data-brief-key={`risk-${i}`}
                    style={{ ...s.reset, ...s.riskMain }}
                    onClick={() => onOpenFile(fileTarget(first, `risk-${i}`))}
                  >
                    <span style={s.riskHead}>
                      <span aria-hidden="true" style={{ color: SEVERITY_COLOR[risk.severity], display: "inline-flex" }}>
                        <KindIcon size={16} />
                      </span>
                      <span>
                        {t(`risks.severity.${risk.severity}`)} · {risk.title}
                      </span>
                    </span>
                    <span style={s.path}>{first}</span>
                  </button>
                  <button
                    type="button"
                    data-brief-key={`risk-${i}-why`}
                    aria-label={t("risks.why", { title: risk.title })}
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? "brief-risk-panel" : undefined}
                    style={{ ...s.reset, ...s.riskWhy }}
                    onClick={() => onToggleRisk(isOpen ? null : i)}
                  >
                    <Icon.ArrowRight size={16} aria-hidden="true" style={{ transform: isOpen ? "rotate(90deg)" : undefined }} />
                  </button>
                </div>
              );
            })}
          </div>
          {open && openRisk !== null && (
            <div id="brief-risk-panel" style={s.panel}>
              <p style={s.explanation}>{open.explanation}</p>
              <ul style={s.fileList}>
                {open.files.map((path, j) => (
                  <li key={j}>
                    <button
                      type="button"
                      data-brief-key={`risk-${openRisk}-file-${j}`}
                      aria-label={t("openFile", { path })}
                      style={{ ...s.reset, ...s.target }}
                      onClick={() => onOpenFile(fileTarget(path, `risk-${openRisk}-file-${j}`))}
                    >
                      <span style={s.path}>{path}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
