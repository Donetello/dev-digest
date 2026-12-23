"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ConfidenceNum, Markdown } from "@devdigest/ui";
import type { AgentColumnFinding } from "@devdigest/shared";
import { lineLabel } from "../../../../_components/finding-format";
import { SeverityWord } from "../SeverityWord";
import { s } from "./styles";

/** One finding of a location, unchanged, with the way to it in Tabs. */
export function OriginalFinding({
  finding,
  agentName,
  onOpen,
}: {
  finding: AgentColumnFinding;
  agentName: string;
  onOpen: () => void;
}) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const titleId = React.useId();

  return (
    <div style={s.original}>
      <div style={s.originalHead}>
        <span style={s.agent}>{agentName}</span>
        <SeverityWord severity={finding.severity} />
        <span id={titleId} style={s.originalTitle}>
          {finding.title}
        </span>
      </div>
      <div style={s.originalHead}>
        <span className="mono" style={s.quiet}>
          {finding.file}:{lineLabel(finding)}
        </span>
        <ConfidenceNum value={finding.confidence} />
      </div>
      <div style={s.prose}>
        <Markdown>{finding.rationale}</Markdown>
      </div>
      {finding.suggestion && (
        <div style={s.prose}>
          <div style={s.fixLabel}>{tReview("finding.suggestedFix")}</div>
          <Markdown>{finding.suggestion}</Markdown>
        </div>
      )}
      <button type="button" style={s.linkButton} aria-describedby={titleId} onClick={onOpen}>
        {t("conflicts.openInTabs")}
      </button>
    </div>
  );
}
