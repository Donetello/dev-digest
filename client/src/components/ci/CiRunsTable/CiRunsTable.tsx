/* CiRunsTable — CI runs, one row per agent. Used by /ci-runs and the agent's CI tab. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, SEV, Icon } from "@devdigest/ui";
import type { CiRun } from "@devdigest/shared";
import { CostBadge } from "@/components/cost-badge";
import { formatRunTime } from "@/components/eval/helpers";

const COLUMNS = [
  "timestamp",
  "repo",
  "pullRequest",
  "agent",
  "verdict",
  "findings",
  "cost",
  "duration",
  "status",
  "job",
] as const;

const STATUS = {
  succeeded: { labelKey: "succeeded", bg: "var(--ok-bg)" },
  no_findings: { labelKey: "noFindings", bg: "var(--bg-hover)" },
  failed: { labelKey: "failed", bg: "var(--crit-bg)" },
} as const;

const SEVERITIES = [
  { severity: "CRITICAL", field: "critical" },
  { severity: "WARNING", field: "warning" },
  { severity: "SUGGESTION", field: "suggestion" },
] as const;

const th: React.CSSProperties = { textAlign: "left", padding: "9px 12px", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--text-secondary)", background: "var(--bg-surface)" };
const td: React.CSSProperties = { padding: "10px 12px", borderTop: "1px solid var(--border)", verticalAlign: "top" };

export function CiRunsTable({ runs }: { runs: CiRun[] }) {
  const t = useTranslations("ci");
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto", background: "var(--bg-elevated)" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead>
          <tr>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" style={th}>
                {t(`runs.table.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((run) => (
            <tr key={run.id}>
              <td className="mono" style={td}>{formatRunTime(run.ran_at)}</td>
              <td className="mono" style={td}>{run.repo}</td>
              <td className="mono" style={td}>
                #{run.pr_number} <span style={{ color: "var(--text-secondary)" }}>{run.head_sha.slice(0, 7)}</span>
              </td>
              <td style={td}>
                {run.agent}
                {run.agent_version != null && <span style={{ color: "var(--text-secondary)" }}> v{run.agent_version}</span>}
              </td>
              <td style={td}>{run.verdict ? t(`runs.verdict.${run.verdict}`) : "—"}</td>
              <td style={td}>
                <Findings run={run} />
              </td>
              <td style={td}>
                <CostBadge usd={run.cost_usd} />
              </td>
              <td className="tnum" style={td}>{Math.round(run.duration_ms / 1000)}s</td>
              <td style={td}>
                <Badge color="var(--text-primary)" bg={STATUS[run.status].bg} dot>
                  {t(`runs.status.${STATUS[run.status].labelKey}`)}
                </Badge>
                {run.status === "failed" && run.error && (
                  <div style={{ marginTop: 4, maxWidth: 260, color: "var(--text-secondary)", wordBreak: "break-word" }}>{run.error}</div>
                )}
              </td>
              <td style={td}>
                <a href={run.github_url} target="_blank" rel="noreferrer" style={{ color: "var(--accent-text)" }}>
                  {t("runs.view")}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Findings({ run }: { run: CiRun }) {
  const t = useTranslations("ci");
  const found = SEVERITIES.filter((s) => run[s.field] > 0);
  if (found.length === 0) return <>—</>;
  return (
    <span style={{ display: "inline-flex", gap: 8 }}>
      {found.map(({ severity, field }) => {
        const I = Icon[SEV[severity].icon];
        const label = t(`runs.severity.${field}`);
        return (
          <span key={severity} title={label} style={{ display: "inline-flex", alignItems: "center", gap: 3, fontWeight: 600 }}>
            <I size={12} style={{ color: SEV[severity].c }} />
            <span className="sr-only">{label} </span>
            <span className="tnum">{run[field]}</span>
          </span>
        );
      })}
    </span>
  );
}
