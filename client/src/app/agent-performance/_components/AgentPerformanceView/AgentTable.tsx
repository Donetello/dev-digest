/* AgentTable — one row per agent. A header sorts, a name opens the details; both use what is already loaded. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import type { AgentPerfRow } from "@devdigest/shared";
import { AcceptRate, CostSourceTag, CostSplit, performanceStyles as s, WithoutCost } from "@/components/performance";
import { compactAge } from "@/lib/format-date";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { sortAgents, SORT_KEYS, type Sort, type SortKey } from "./helpers";

const button: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, padding: 0, border: "none", background: "transparent", font: "inherit", color: "inherit", letterSpacing: "inherit", textTransform: "inherit", cursor: "pointer" };

export function AgentTable({ agents, minDecisions, viewQuery }: { agents: AgentPerfRow[]; minDecisions: number; viewQuery: string }) {
  const t = useTranslations("agentPerformance.table");
  const [sort, setSort] = React.useState<Sort>({ key: "accept", desc: true });
  const [open, setOpen] = React.useState<ReadonlySet<string>>(new Set());
  const sortBy = (key: SortKey) =>
    setSort((now) => (now.key === key ? { key, desc: !now.desc } : { key, desc: key !== "agent" }));
  const toggle = (key: string) =>
    setOpen((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <>
      <div style={s.tableWrap}>
        <table aria-label={t("caption")} style={s.table}>
          <thead>
            <tr>
              {SORT_KEYS.map((key) => (
                <SortHeader key={key} label={t(key)} sort={sort.key === key ? sort : null} onSort={() => sortBy(key)} />
              ))}
              <th scope="col" style={s.th}>
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sortAgents(agents, sort).map((a) => (
              <AgentRow
                key={a.key}
                agent={a}
                minDecisions={minDecisions}
                viewQuery={viewQuery}
                open={open.has(a.key)}
                onToggle={() => toggle(a.key)}
              />
            ))}
          </tbody>
        </table>
      </div>
      {sort.key === "accept" && agents.some((a) => a.small_sample) && (
        <p style={{ ...s.muted, marginTop: 8 }}>{t("rankNote", { min: minDecisions })}</p>
      )}
    </>
  );
}

function SortHeader({ label, sort, onSort }: { label: string; sort: Sort | null; onSort: () => void }) {
  const I = sort?.desc === false ? Icon.ArrowUp : Icon.ArrowDown;
  return (
    <th scope="col" aria-sort={sort ? (sort.desc ? "descending" : "ascending") : undefined} style={s.th}>
      <button type="button" onClick={onSort} style={button}>
        {label}
        <I size={12} aria-hidden style={{ visibility: sort ? "visible" : "hidden" }} />
      </button>
    </th>
  );
}

function AgentRow({
  agent: a,
  minDecisions,
  viewQuery,
  open,
  onToggle,
}: {
  agent: AgentPerfRow;
  minDecisions: number;
  viewQuery: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations("agentPerformance.table");
  const tCommon = useTranslations("common");
  const detailsId = React.useId();
  const name = a.agent_name ?? t("unknownAgent");
  const age = compactAge(a.last_run_at);
  const Chevron = open ? Icon.ChevronDown : Icon.ChevronRight;
  return (
    <>
      <tr>
        <th scope="row" style={{ ...s.td, textAlign: "left", fontWeight: 600 }}>
          <span style={s.inline}>
            {a.runs > 0 ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? detailsId : undefined}
                title={t("expand", { name })}
                onClick={onToggle}
                style={button}
              >
                <Chevron size={14} aria-hidden />
                {name}
              </button>
            ) : (
              <span style={{ paddingLeft: 20 }}>{name}</span>
            )}
            {a.agent_id === null && <Badge>{t("notInWorkspace")}</Badge>}
          </span>
        </th>
        <td className="tnum" style={s.td}>{a.runs}</td>
        {a.runs === 0 ? (
          <td colSpan={4} style={{ ...s.td, color: "var(--text-secondary)" }}>{t("noRuns")}</td>
        ) : (
          <>
            <td className="tnum" style={s.td}>
              <span style={s.inline}>
                {formatRunCost(a.avg_cost_usd)}
                <CostSourceTag totals={a} />
              </span>
            </td>
            <td className="tnum" style={s.td}>{formatRunDuration(a.avg_duration_ms)}</td>
            <td style={s.td}>
              <AcceptRate totals={a} minDecisions={minDecisions} />
            </td>
            <td style={{ ...s.td, color: "var(--text-secondary)" }}>{age ? tCommon("time.ago", { age }) : "—"}</td>
          </>
        )}
        <td style={{ ...s.td, textAlign: "right" }}>
          {a.agent_id !== null && (
            <Link href={`/agents/${a.agent_id}?${viewQuery}`} aria-label={t("viewLabel", { name })} style={s.link}>
              {t("view")}
            </Link>
          )}
        </td>
      </tr>
      {open && a.runs > 0 && (
        <tr id={detailsId}>
          <td colSpan={SORT_KEYS.length + 1} style={{ ...s.td, background: "var(--bg-surface)", whiteSpace: "normal" }}>
            <Details agent={a} />
          </td>
        </tr>
      )}
    </>
  );
}

function Details({ agent: a }: { agent: AgentPerfRow }) {
  const t = useTranslations("agentPerformance.details");
  const items = [
    {
      key: "total",
      value: (
        <span style={s.inline}>
          {formatRunCost(a.total_cost_usd)}
          <CostSourceTag totals={a} />
          <CostSplit totals={a} />
          <WithoutCost totals={a} />
        </span>
      ),
    },
    { key: "runs", value: t("runsValue", { done: a.runs - a.failed - a.cancelled, failed: a.failed, cancelled: a.cancelled }) },
    { key: "source", value: t("sourceValue", { local: a.runs - a.ci, ci: a.ci }) },
    { key: "findings", value: t("findingsValue", { accepted: a.accepted, dismissed: a.dismissed, open: a.findings - a.accepted - a.dismissed }) },
  ] as const;
  return (
    <dl style={{ display: "flex", flexWrap: "wrap", gap: "10px 32px", margin: 0, paddingLeft: 20 }}>
      {items.map((x) => (
        <div key={x.key}>
          <dt style={s.muted}>{t(x.key)}</dt>
          <dd className="tnum" style={{ margin: 0 }}>{x.value}</dd>
        </div>
      ))}
    </dl>
  );
}
