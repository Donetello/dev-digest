/* TabsView — one tab per agent: its card and its findings as the PR page's finding cards
   (ui.md, section 5). The chosen agent and finding come from the address. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { CircularScore } from "@devdigest/ui";
import type { AgentColumn, MultiAgentRun } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { agentColor, columnNote, sortFindings } from "../../helpers";
import { ColumnFindingCard } from "./ColumnFindingCard";
import { s } from "./styles";

export function TabsView({
  run,
  alsoFlagged,
  agent,
  finding,
  openRequest,
  onChooseAgent,
  onOpenTrace,
}: {
  run: MultiAgentRun;
  /** Finding id -> names of the other agents that flagged it. */
  alsoFlagged: Map<string, string[]>;
  /** The run id of the agent the address names. */
  agent: string | null;
  /** The finding the address names. */
  finding: string | null;
  /** Grows with every press that opens a finding, so a folded card opens again. */
  openRequest: number;
  onChooseAgent: (runId: string) => void;
  onOpenTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const uid = React.useId();
  const tabs = React.useRef(new Map<string, HTMLButtonElement>());
  const nameOf = (c: AgentColumn) => c.agent_name ?? tReview("reviewRun.agentFallback");

  // The address may name an agent or a finding that is not (or no longer) there.
  const column =
    run.columns.find((c) => c.run_id === agent) ??
    run.columns.find((c) => c.findings?.some((f) => f.id === finding)) ??
    run.columns[0]!;
  const index = run.columns.indexOf(column);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const count = run.columns.length;
    const next = {
      ArrowRight: (index + 1) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = run.columns[next]!.run_id;
    tabs.current.get(target)?.focus();
    onChooseAgent(target);
  };

  return (
    <>
      <div role="tablist" aria-label={t("tabs.label")} style={s.tablist} onKeyDown={onKeyDown}>
        {run.columns.map((c, i) => {
          const chosen = c.run_id === column.run_id;
          return (
            <button
              key={c.run_id}
              ref={(el) => {
                if (el) tabs.current.set(c.run_id, el);
                else tabs.current.delete(c.run_id);
              }}
              id={`${uid}-tab-${c.run_id}`}
              type="button"
              role="tab"
              aria-selected={chosen}
              aria-controls={`${uid}-panel`}
              tabIndex={chosen ? 0 : -1}
              style={s.tab(chosen, agentColor(i))}
              onClick={() => onChooseAgent(c.run_id)}
            >
              {nameOf(c)}{" "}
              <span className="tnum" style={s.quiet}>
                {c.status === "done" && c.score !== null ? c.score : t(`status.${c.status}`)}
              </span>
            </button>
          );
        })}
      </div>

      <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${column.run_id}`} style={s.panel}>
        <AgentCard
          column={column}
          name={nameOf(column)}
          color={agentColor(index)}
          onOpenTrace={onOpenTrace}
        />
        <Findings
          key={column.run_id}
          column={column}
          prId={run.pr_id}
          alsoFlagged={alsoFlagged}
          finding={finding}
          openRequest={openRequest}
        />
      </div>
    </>
  );
}

function AgentCard({
  column,
  name,
  color,
  onOpenTrace,
}: {
  column: AgentColumn;
  name: string;
  color: string;
  onOpenTrace: (runId: string) => void;
}) {
  const t = useTranslations("multiAgent");
  const note = columnNote(column);
  const hasResult = column.status === "done" && column.findings !== null;

  return (
    <div style={s.card(color)}>
      {column.status === "done" && column.score !== null && <CircularScore score={column.score} size={44} />}
      <div style={s.cardText}>
        <h2 style={s.name}>{name}</h2>
        {column.agent_id === null && <div style={s.quiet}>{t("column.deletedAgent")}</div>}
        {hasResult && <p style={s.summary}>{column.summary || t("tabs.noSummary")}</p>}
        {note && <p style={s.summary}>{t(note)}</p>}
        {column.status === "failed" && column.error && <p style={s.summary}>{column.error}</p>}
      </div>
      <div style={s.cardSide}>
        <button type="button" style={s.textButton} onClick={() => onOpenTrace(column.run_id)}>
          {t("column.viewTrace")}
        </button>
        {column.status !== "running" && (
          <span className="mono tnum" style={s.quiet}>
            {formatRunDuration(column.duration_ms)} · {formatRunCost(column.cost_usd)}
          </span>
        )}
      </div>
    </div>
  );
}

function Findings({
  column,
  prId,
  alsoFlagged,
  finding,
  openRequest,
}: {
  column: AgentColumn;
  prId: string;
  alsoFlagged: Map<string, string[]>;
  finding: string | null;
  openRequest: number;
}) {
  const t = useTranslations("multiAgent");
  const chosenRef = React.useRef<HTMLDivElement>(null);
  const findings = column.status === "done" ? sortFindings(column.findings ?? []) : [];
  const chosen = findings.some((f) => f.id === finding) ? finding : null;
  const openId = chosen ?? findings[0]?.id;

  React.useEffect(() => {
    // jsdom has no scrollIntoView.
    chosenRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [chosen, openRequest]);

  return (
    <div style={s.list}>
      {findings.map((f) => {
        const also = alsoFlagged.get(f.id);
        const isChosen = f.id === chosen;
        return (
          // The key remounts the chosen card, so it opens also after it was folded.
          <div key={isChosen ? `${f.id}:${openRequest}` : f.id} ref={isChosen ? chosenRef : undefined}>
            <ColumnFindingCard finding={f} prId={prId} defaultExpanded={f.id === openId} />
            {also && <div style={s.also}>{t("column.also", { agents: also.join(", ") })}</div>}
          </div>
        );
      })}
    </div>
  );
}
