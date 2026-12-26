/* StatsTab — runs, cost, duration and accept rate of one agent over a period, its findings and its latest runs.
   The totals come from the same server function as Agent Performance. Reading only: nothing here starts a run. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import type { AgentStats } from "@devdigest/shared";
import {
  AcceptNotes,
  CostNote,
  CostSourceTag,
  CostSplit,
  performanceStyles as s,
  PeriodPicker,
  RunNotes,
  Tile,
  usePeriod,
  WithoutCost,
} from "@/components/performance";
import { formatPct } from "@/components/eval/helpers";
import { formatDay } from "@/lib/format-date";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { useAgentStats } from "@/lib/hooks/performance";
import { CountBars } from "./CountBars";
import { RunHistoryTable } from "./RunHistoryTable";

export function StatsTab({ agentId }: { agentId: string }) {
  const [period, setPeriod] = usePeriod();
  const stats = useAgentStats(agentId, period);
  return (
    <div style={{ maxWidth: 1100 }}>
      <div style={{ marginBottom: 16 }}>
        <PeriodPicker period={period} onChange={setPeriod} />
      </div>
      <StatsBody stats={stats} />
    </div>
  );
}

function StatsBody({ stats }: { stats: ReturnType<typeof useAgentStats> }) {
  const t = useTranslations("agentPerformance");
  if (stats.isPending) {
    return (
      <div role="status" aria-label={t("stats.loading")}>
        <div style={s.tiles}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={104} />
          ))}
        </div>
        <Skeleton height={220} />
      </div>
    );
  }
  // Also after a failed refresh: old numbers without a word would pass for current ones.
  if (stats.isError) {
    return <ErrorState title={t("stats.loadError")} body={stats.error.message} onRetry={() => void stats.refetch()} />;
  }
  if (stats.data.latest_run_at === null) {
    return <EmptyState icon="BarChart" title={t("stats.neverTitle")} body={t("stats.neverBody")} />;
  }
  if (stats.data.totals.runs === 0) {
    return (
      <EmptyState
        icon="Calendar"
        title={t("empty.periodTitle")}
        body={t("empty.periodBody", { date: formatDay(stats.data.latest_run_at) })}
      />
    );
  }
  return <LoadedStats stats={stats.data} />;
}

function LoadedStats({ stats }: { stats: AgentStats }) {
  const t = useTranslations("agentPerformance");
  const { totals } = stats;
  return (
    <>
      <div style={s.tiles}>
        <Tile label={t("metric.runs")} notes={<RunNotes totals={totals} />}>
          <span className="tnum">{totals.runs}</span>
        </Tile>
        <Tile
          label={t("metric.avgCost")}
          notes={
            <>
              {totals.total_cost_usd !== null && (
                <span>{t("metric.totalCost", { cost: formatRunCost(totals.total_cost_usd) })}</span>
              )}
              <CostSplit totals={totals} />
              <WithoutCost totals={totals} />
            </>
          }
        >
          <span className="tnum">{formatRunCost(totals.avg_cost_usd)}</span>
          <CostSourceTag totals={totals} />
        </Tile>
        <Tile label={t("metric.avgDuration")} notes={<span>{t("metric.doneOnly")}</span>}>
          <span className="tnum">{formatRunDuration(totals.avg_duration_ms)}</span>
        </Tile>
        <Tile
          label={t("metric.acceptRate")}
          notes={
            <>
              {totals.accept_rate === null && <span>{t("metric.noDecisions")}</span>}
              <AcceptNotes totals={totals} minDecisions={stats.min_decisions} />
              <span>{t("metric.ofFindings", { count: totals.findings })}</span>
            </>
          }
        >
          <span className="tnum">{formatPct(totals.accept_rate)}</span>
        </Tile>
      </div>

      <div style={{ ...s.tiles, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <CountBars title={t("stats.bySeverity")} counts={stats.findings_by_severity} />
        <CountBars title={t("stats.byCategory")} counts={stats.findings_by_category} />
      </div>
      {totals.ci > 0 && <p style={{ ...s.costNote, marginTop: 0, marginBottom: 16 }}>{t("stats.ciFindings")}</p>}

      <RunHistoryTable runs={stats.history} total={totals.runs} />
      <CostNote />
    </>
  );
}
