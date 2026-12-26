/* ColumnsView — one column per agent (ui.md, section 3). Everything from agents and providers is
   rendered as text. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CircularScore, Icon } from "@devdigest/ui";
import type { AgentColumn, MultiAgentRun } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { lineLabel, severityColor } from "../../../../_components/finding-format";
import { agentColor, columnNote, sortFindings } from "../../helpers";
import { SeverityWord } from "../SeverityWord";
import { Elapsed } from "./Elapsed";
import { s } from "./styles";

export function ColumnsView({
  run,
  alsoFlagged,
  onOpenFinding,
  onOpenTrace,
}: {
  run: MultiAgentRun;
  /** Finding id -> names of the other agents that flagged it. */
  alsoFlagged: Map<string, string[]>;
  onOpenFinding: (runId: string, findingId: string) => void;
  onOpenTrace: (runId: string) => void;
}) {
  return (
    <div style={s.row}>
      {run.columns.map((column, index) => (
        <Column
          key={column.run_id}
          column={column}
          color={agentColor(index)}
          startedAt={run.ran_at}
          alsoFlagged={alsoFlagged}
          onOpenFinding={onOpenFinding}
          onOpenTrace={onOpenTrace}
        />
      ))}
    </div>
  );
}

function Column({
  column,
  color,
  startedAt,
  alsoFlagged,
  onOpenFinding,
  onOpenTrace,
}: {
  column: AgentColumn;
  color: string;
  startedAt: string;
  alsoFlagged: Map<string, string[]>;
  onOpenFinding: (runId: string, findingId: string) => void;
  onOpenTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const titleId = React.useId();
  const name = column.agent_name ?? tReview("reviewRun.agentFallback");
  const note = columnNote(column);
  const findings = column.status === "done" ? sortFindings(column.findings ?? []) : [];

  return (
    <section style={s.column(color)} aria-labelledby={titleId}>
      <header style={s.head}>
        <span style={s.tile(color)}>
          <Icon.Cpu size={15} aria-hidden />
        </span>
        <div style={s.headText}>
          <h2 id={titleId} style={s.name} title={name}>
            {name}
          </h2>
          {column.agent_id === null && <div style={s.quiet}>{t("column.deletedAgent")}</div>}
          <div className="mono tnum" style={s.quiet}>
            {t(`status.${column.status}`)}
            {" · "}
            {column.status === "running" ? (
              <Elapsed since={startedAt} />
            ) : (
              `${formatRunDuration(column.duration_ms)} · ${formatRunCost(column.cost_usd)}`
            )}
          </div>
        </div>
        {column.status === "done" && column.score !== null && (
          <CircularScore score={column.score} size={32} stroke={3} />
        )}
      </header>

      <div style={s.body}>
        {note && <p style={s.note}>{t(note)}</p>}
        {column.status === "failed" && column.error && <p style={s.note}>{column.error}</p>}
        {findings.map((f) => {
          const also = alsoFlagged.get(f.id);
          return (
            <button
              key={f.id}
              type="button"
              style={s.finding(severityColor(f.severity))}
              onClick={() => onOpenFinding(column.run_id, f.id)}
            >
              <SeverityWord severity={f.severity} />
              <span style={s.findingTitle}>{f.title}</span>
              <span className="mono" style={s.quiet}>
                {f.file}:{lineLabel(f)}
              </span>
              {also && <span style={s.quiet}>{t("column.also", { agents: also.join(", ") })}</span>}
              {f.accepted_at && <span style={s.quiet}>{t("column.accepted")}</span>}
              {f.dismissed_at && <span style={s.quiet}>{t("column.dismissed")}</span>}
            </button>
          );
        })}
      </div>

      <footer style={s.foot}>
        <button type="button" style={s.textButton} onClick={() => onOpenTrace(column.run_id)}>
          {t("column.viewTrace")}
        </button>
        {column.status === "done" && column.findings !== null && (
          <span style={s.quiet}>{t("column.findingsCount", { count: column.findings.length })}</span>
        )}
      </footer>
    </section>
  );
}
