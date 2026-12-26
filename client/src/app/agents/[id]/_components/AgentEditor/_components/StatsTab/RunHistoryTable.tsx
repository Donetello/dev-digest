/* RunHistoryTable — the newest runs of the period, each with a link to its trace or its CI job. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { AgentStatsRun } from "@devdigest/shared";
import { performanceStyles as s, SourceBadge } from "@/components/performance";
import { formatRunTime } from "@/components/eval/helpers";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";

const COLUMNS = ["time", "pr", "status", "duration", "tokens", "cost", "findings", "source", "link"] as const;
const STATUSES = ["done", "failed", "cancelled"] as const;
type Status = (typeof STATUSES)[number];
const isStatus = (value: string | null): value is Status => (STATUSES as readonly (string | null)[]).includes(value);

/** Tokens of a run that never reached the model are stored as 0; that is "nothing used", not unknown. */
function tokens(run: AgentStatsRun): string {
  if (run.tokens_in === null && run.tokens_out === null) return "—";
  return ((run.tokens_in ?? 0) + (run.tokens_out ?? 0)).toLocaleString("en");
}

export function RunHistoryTable({ runs, total }: { runs: AgentStatsRun[]; total: number }) {
  const t = useTranslations("agentPerformance.stats");
  const titleId = React.useId();
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId} style={s.panelTitle}>
        {t("history")}
      </h2>
      <div style={s.tableWrap}>
        <table aria-labelledby={titleId} style={s.table}>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th key={c} scope="col" style={s.th}>
                  {t(`columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id}>
                <td className="mono" style={s.td}>{formatRunTime(run.ran_at)}</td>
                <td className="mono" style={s.td}>{run.pr_number === null ? "—" : `#${run.pr_number}`}</td>
                <td style={{ ...s.td, ...(run.status === "failed" ? { color: "var(--crit)" } : {}) }}>
                  {t(`status.${isStatus(run.status) ? run.status : "unknown"}`)}
                </td>
                <td className="tnum" style={s.td}>{formatRunDuration(run.duration_ms)}</td>
                <td className="tnum" style={s.td}>{tokens(run)}</td>
                <td className="tnum" style={s.td}>
                  <span style={s.inline}>
                    {formatRunCost(run.cost_usd)}
                    {run.cost_source && <SourceBadge kind={run.cost_source} />}
                  </span>
                </td>
                <td className="tnum" style={s.td}>{run.status === "done" ? (run.findings ?? "—") : "—"}</td>
                <td style={s.td}>{t(`source.${run.source}`)}</td>
                <td style={s.td}>
                  <RunLink run={run} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {runs.length < total && (
        <p style={{ ...s.muted, marginTop: 8 }}>{t("historyCount", { shown: runs.length, total })}</p>
      )}
    </section>
  );
}

function RunLink({ run }: { run: AgentStatsRun }) {
  const t = useTranslations("agentPerformance.stats");
  if (run.github_url) {
    return (
      <a href={run.github_url} target="_blank" rel="noreferrer" style={s.link}>
        {t("viewJob")}
      </a>
    );
  }
  if (run.repo_id === null || run.pr_number === null) return <>—</>;
  return (
    <Link href={`/repos/${run.repo_id}/pulls/${run.pr_number}?tab=findings&trace=${run.id}`} style={s.link}>
      {t("viewTrace")}
    </Link>
  );
}
