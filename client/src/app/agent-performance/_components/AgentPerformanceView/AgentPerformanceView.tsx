/* AgentPerformanceView — /agent-performance: all agents of the workspace over one period. Sorting and
   expanding work on the loaded answer; nothing on this screen starts a review or a model call. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, SectionLabel, Skeleton } from "@devdigest/ui";
import type { AgentPerf } from "@devdigest/shared";
import { PageContainer } from "@/components/page-shell";
import { CostNote, CostSourceTag, performanceStyles as s, PeriodPicker, usePeriod } from "@/components/performance";
import { formatDay } from "@/lib/format-date";
import { useAgentPerformance } from "@/lib/hooks/performance";
import { periodParams } from "@/lib/period";
import { AgentTable } from "./AgentTable";
import { CostDonut } from "./CostDonut";
import { SummaryTiles } from "./SummaryTiles";

export function AgentPerformanceView() {
  const t = useTranslations("agentPerformance");
  const [period, setPeriod] = usePeriod();
  const perf = useAgentPerformance(period);
  return (
    <PageContainer
      title={t("title")}
      subtitle={t("subtitle")}
      actions={<PeriodPicker period={period} onChange={setPeriod} />}
    >
      <PerformanceBody perf={perf} viewQuery={`tab=stats&${periodParams(period)}`} />
    </PageContainer>
  );
}

function PerformanceBody({ perf, viewQuery }: { perf: ReturnType<typeof useAgentPerformance>; viewQuery: string }) {
  const t = useTranslations("agentPerformance");
  if (perf.isPending) {
    return (
      <div role="status" aria-label={t("loading")}>
        <div style={s.tiles}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={116} />
          ))}
        </div>
        <Skeleton height={260} />
      </div>
    );
  }
  // Also after a failed refresh: old numbers without a word would pass for current ones.
  if (perf.isError) {
    return <ErrorState title={t("loadError")} body={perf.error.message} onRetry={() => void perf.refetch()} />;
  }
  if (perf.data.latest_run_at === null) {
    return <EmptyState icon="Activity" title={t("empty.neverTitle")} body={t("empty.neverBody")} />;
  }
  if (perf.data.totals.runs === 0) {
    return (
      <EmptyState
        icon="Calendar"
        title={t("empty.periodTitle")}
        body={t("empty.periodBody", { date: formatDay(perf.data.latest_run_at) })}
      />
    );
  }
  return <LoadedPerformance perf={perf.data} viewQuery={viewQuery} />;
}

function LoadedPerformance({ perf, viewQuery }: { perf: AgentPerf; viewQuery: string }) {
  const t = useTranslations("agentPerformance");
  // Color follows the agent or the model, not its place in the list.
  const agentOrder = perf.agents.map((a) => a.key);
  const modelOrder = perf.cost_by_model.map((m) => m.key).sort();
  return (
    <>
      <SummaryTiles perf={perf} />
      <AgentTable agents={perf.agents} minDecisions={perf.min_decisions} viewQuery={viewQuery} />
      <section aria-label={t("breakdown.title")} style={{ marginTop: 28 }}>
        <SectionLabel icon="DollarSign">
          <span style={s.inline}>
            {t("breakdown.title")}
            <CostSourceTag totals={perf.totals} />
          </span>
        </SectionLabel>
        {perf.totals.total_cost_usd === null ? (
          <p style={s.muted}>{t("breakdown.none")}</p>
        ) : (
          <div style={{ ...s.tiles, gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", marginBottom: 0 }}>
            <CostDonut
              title={t("breakdown.byAgent")}
              total={perf.totals.total_cost_usd}
              segments={perf.cost_by_agent}
              order={agentOrder}
              unknown={t("table.unknownAgent")}
            />
            <CostDonut
              title={t("breakdown.byModel")}
              total={perf.totals.total_cost_usd}
              segments={perf.cost_by_model}
              order={modelOrder}
              unknown={t("breakdown.unknownModel")}
            />
          </div>
        )}
        <CostNote />
      </section>
    </>
  );
}
