import React from "react";
import { Icon } from "@devdigest/ui";
import type { AgentColumnFinding } from "@devdigest/shared";
import { severityColor } from "../../../_components/finding-format";

const ICON = { CRITICAL: Icon.AlertOctagon, WARNING: Icon.AlertTriangle, SUGGESTION: Icon.Lightbulb } as const;

/** Severity as an icon and its word. Only the icon is coloured: the severity colours fail as text. */
export function SeverityWord({ severity }: { severity: AgentColumnFinding["severity"] }) {
  const SeverityIcon = ICON[severity];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 700 }}>
      <SeverityIcon size={12} aria-hidden style={{ color: severityColor(severity) }} />
      {severity}
    </span>
  );
}
