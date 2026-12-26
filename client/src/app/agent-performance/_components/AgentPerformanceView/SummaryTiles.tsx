/* SummaryTiles — total runs, total cost, accept rate of all agents together, and the most active agent. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Sparkline } from "@devdigest/ui";
import type { AgentPerf } from "@devdigest/shared";
import { AcceptNotes, CostSourceTag, CostSplit, RunNotes, Tile, performanceStyles as s, WithoutCost } from "@/components/performance";
import { formatPct } from "@/components/eval/helpers";
import { formatRunCost } from "@/lib/format-run";

export function SummaryTiles({ perf }: { perf: AgentPerf }) {
  const t = useTranslations("agentPerformance");
  const { totals, most_active: top } = perf;
  return (
    <div style={s.tiles}>
      <Tile label={t("summary.totalRuns")} notes={<RunNotes totals={totals} />}>
        <span className="tnum">{totals.runs}</span>
        <span role="img" aria-label={t("summary.trend")} style={{ marginLeft: "auto" }}>
          <Sparkline data={perf.runs_trend} w={90} h={28} />
        </span>
      </Tile>
      <Tile
        label={t("summary.totalCost")}
        notes={
          <>
            <CostSplit totals={totals} />
            <CostChange now={totals.total_cost_usd} before={perf.previous_cost_usd} />
            <WithoutCost totals={totals} />
          </>
        }
      >
        <span className="tnum">{formatRunCost(totals.total_cost_usd)}</span>
        <CostSourceTag totals={totals} />
      </Tile>
      <Tile
        label={t("summary.avgAcceptRate")}
        notes={
          totals.accept_rate === null ? (
            <span>{t("metric.noDecisions")}</span>
          ) : (
            <AcceptNotes totals={totals} minDecisions={perf.min_decisions} />
          )
        }
      >
        <span className="tnum">{formatPct(totals.accept_rate)}</span>
      </Tile>
      <Tile
        label={t("summary.mostActive")}
        notes={
          top && (
            <>
              <span>{t("summary.mostActiveRuns", { runs: top.runs })}</span>
              {top.tied_with > 0 && <span>{t("summary.tied", { count: top.tied_with })}</span>}
            </>
          )
        }
      >
        <span style={{ fontSize: 17, overflowWrap: "anywhere" }}>
          {top ? (top.agent_name ?? t("table.unknownAgent")) : "—"}
        </span>
      </Tile>
    </div>
  );
}

/** Nothing when one of the two costs is unknown: "+$0.21" against no data would be an invented growth. */
function CostChange({ now, before }: { now: number | null; before: number | null }) {
  const t = useTranslations("agentPerformance.summary");
  if (now === null || before === null) return null;
  const amount = formatRunCost(Math.abs(now - before));
  if (amount === formatRunCost(0)) return <span>{t("costSame")}</span>;
  return <span>{t(now > before ? "costMore" : "costLess", { amount })}</span>;
}
