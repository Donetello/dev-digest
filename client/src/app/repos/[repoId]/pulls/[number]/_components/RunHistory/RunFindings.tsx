/* RunFindings — a timeline run's findings as per-severity icon counts + "· N blockers";
   hovering the counts shows a tooltip listing the findings (design prdetail_runs
   RunFindings / FindingsTooltip). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import {
  Icon,
  SEV,
  SeverityBadge,
  CategoryTag,
  ConfidenceNum,
  type Category,
  type Severity as UiSeverity,
} from "@devdigest/ui";
import type { FindingRecord } from "@devdigest/shared";
import { SEVERITY_LEVELS } from "../FindingsPanel/constants";
import { countBySeverity } from "../FindingsPanel/helpers";
import { lineLabel } from "../../../../_components/finding-format";
import { s } from "./styles";

/** Markdown markers dropped from the one-line rationale preview. */
const MD_MARKERS = /\*\*|`/g;

export function RunFindings({ findings, blockers }: { findings: FindingRecord[]; blockers: number }) {
  const t = useTranslations("prReview");
  const [show, setShow] = React.useState(false);
  const counts = countBySeverity(findings);
  return (
    <div onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)} style={s.counts}>
      {SEVERITY_LEVELS.filter((sev) => counts[sev] > 0).map((sev) => {
        const I = Icon[SEV[sev].icon];
        return (
          <span key={sev} data-testid={`run-sev-${sev}`} style={s.sevCount(SEV[sev].c)}>
            <I size={12.5} />
            <span className="tnum">{counts[sev]}</span>
          </span>
        );
      })}
      {blockers > 0 && <span style={s.blockers}>{t("runStatus.blockers", { count: blockers }).trim()}</span>}
      {show && findings.length > 0 && (
        <div style={s.tooltip} onClick={(e) => e.stopPropagation()}>
          <div style={s.tooltipHead}>
            <Icon.AlertOctagon size={12} />
            {t("timeline.findingsTooltip", { count: findings.length })}
          </div>
          <div style={s.tooltipList}>
            {findings.map((f, i) => (
              <div key={f.id} style={s.tooltipItem(i < findings.length - 1)}>
                <div style={s.tooltipTitleRow}>
                  <SeverityBadge severity={f.severity as UiSeverity} compact />
                  <span style={s.tooltipTitle}>{f.title}</span>
                  <CategoryTag category={f.category as Category} />
                </div>
                <div style={s.tooltipMeta}>
                  <span className="mono" style={s.tooltipFile}>
                    {f.file}:{lineLabel(f)}
                  </span>
                  <ConfidenceNum value={f.confidence} />
                </div>
                <div style={s.tooltipRationale}>{f.rationale.replace(MD_MARKERS, "")}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
