/* AgentEvalView — /eval/<agentId>?period=…: the agent's metric cards, trend and recent runs, with the dip banner,
   Run eval and Compare. The agent and the period live in the URL; the pure derivations are in ../../helpers. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, ErrorState, Icon, Skeleton } from "@devdigest/ui";
import type { EvalRun } from "@devdigest/shared";
import { PageContainer } from "@/components/page-shell";
import { latestDoneFull, previousDoneFull } from "@/components/eval/helpers";
import { MetricCards } from "@/components/eval/MetricCards/MetricCards";
import { RunEvalDialog } from "@/components/eval/RunEvalDialog/RunEvalDialog";
import { useAgents } from "@/lib/hooks/agents";
import { useEvalCases, useEvalRuns } from "@/lib/hooks/eval";
import { CompareModal } from "../CompareModal/CompareModal";
import { MetricTrend } from "../MetricTrend/MetricTrend";
import { RecentRunsTable } from "../RecentRunsTable/RecentRunsTable";
import { dipBanner, doneFullOldestFirst, periodSince, resolvePeriod, type BannerMetric, type Period } from "../../helpers";

const SPARK_RUNS = 10;

export function AgentEvalView({ agentId }: { agentId: string }) {
  const t = useTranslations("eval");
  const router = useRouter();
  const search = useSearchParams();
  const period = resolvePeriod(search.get("period"));
  const since = React.useMemo(() => periodSince(period, new Date()), [period]);

  const agents = useAgents();
  const agent = (agents.data ?? []).find((a) => a.id === agentId);
  const owner = agent ? { kind: "agent" as const, id: agentId } : null;
  const runs = useEvalRuns(owner, since);
  const cases = useEvalCases(owner);
  const fullRuns = (runs.data ?? []).filter((r) => r.scope === "full");
  // Whether the agent has any run at all, asked only when the period shows none.
  const needAll = !!owner && period !== "all" && runs.isSuccess && fullRuns.length === 0;
  const allRuns = useEvalRuns(needAll ? owner : null, null);

  const [running, setRunning] = React.useState(false);
  const [comparing, setComparing] = React.useState<{ older: EvalRun; newer: EvalRun } | null>(null);

  const go = (nextAgent: string, nextPeriod: Period) => router.replace(`/eval/${nextAgent}?period=${nextPeriod}`);

  if (agents.isLoading) return <Loading label={t("agentDashboard.loading")} />;
  if (agents.isError) return <ErrorState title={t("agentDashboard.loadError")} onRetry={() => void agents.refetch()} />;
  if (!agent) {
    return (
      <PageContainer title={t("agentDashboard.notFound")}>
        <p style={{ margin: "0 0 12px", color: "var(--text-primary)" }}>{t("agentDashboard.notFoundBody")}</p>
        <Link href="/eval" style={{ color: "var(--accent-text)", textDecoration: "underline" }}>
          {t("agentDashboard.notFoundLink")}
        </Link>
      </PageContainer>
    );
  }

  const done = doneFullOldestFirst(fullRuns);
  const latest = latestDoneFull(fullRuns);
  const previous = previousDoneFull(fullRuns);
  const banner = dipBanner(latest, previous);

  const periodSelect = (
    <select aria-label={t("agentDashboard.periodSelect")} value={period} onChange={(e) => go(agentId, resolvePeriod(e.target.value))} style={select}>
      {(["7d", "30d", "90d", "all"] as const).map((p) => (
        <option key={p} value={p}>
          {t(`agentDashboard.periods.${p}`)}
        </option>
      ))}
    </select>
  );

  const actions = (
    <>
      <select aria-label={t("agentDashboard.agentSelect")} value={agentId} onChange={(e) => go(e.target.value, period)} style={select}>
        {(agents.data ?? []).map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      {periodSelect}
      <Button kind="primary" icon="Play" onClick={() => setRunning(true)}>
        {t("agentDashboard.runEval")}
      </Button>
    </>
  );

  let body: React.ReactNode;
  if (runs.isLoading || cases.isLoading) {
    body = <Loading label={t("agentDashboard.loading")} />;
  } else if (runs.isError || cases.isError) {
    body = <ErrorState title={t("agentDashboard.loadError")} onRetry={() => { void runs.refetch(); void cases.refetch(); }} />;
  } else if (fullRuns.length === 0) {
    const hasAny = (allRuns.data ?? []).some((r) => r.scope === "full");
    body =
      period !== "all" && hasAny ? (
        <div style={{ display: "grid", gap: 12, justifyItems: "start" }}>
          <p style={{ margin: 0, color: "var(--text-primary)" }}>
            {t("agentDashboard.noRunsPeriod", { period: t(`agentDashboard.periodsLast.${period}`) })}
          </p>
          <Button kind="secondary" onClick={() => go(agentId, "all")}>
            {t("agentDashboard.showAll")}
          </Button>
        </div>
      ) : (
        <p style={{ margin: 0, color: "var(--text-primary)" }}>{t("agentDashboard.noRuns")}</p>
      );
  } else {
    body = (
      <div style={{ display: "grid", gap: 22 }}>
        {banner && (
          <div role="status" style={bannerStyle}>
            <Icon.AlertTriangle size={16} />
            <span>{bannerText(banner, t)}</span>
          </div>
        )}
        <MetricCards latest={latest} previous={previous} spark={done.slice(-SPARK_RUNS)} />
        <section style={{ display: "grid", gap: 10 }}>
          <h2 style={sectionTitle}>{t("agentDashboard.trend.heading")}</h2>
          <MetricTrend runs={fullRuns} />
        </section>
        <RecentRunsTable runs={fullRuns} onCompare={(older, newer) => setComparing({ older, newer })} />
      </div>
    );
  }

  return (
    <>
    <div style={backRow}>
      <Link href="/eval" style={backLink}>
        {t("agentDashboard.back")}
      </Link>
    </div>
    <PageContainer
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          {agent.name}
          <Badge color="var(--text-secondary)" mono>
            {agent.model}
          </Badge>
        </span>
      }
      subtitle={t("agentDashboard.subtitle", {
        runs: fullRuns.length,
        cases: cases.data?.cases.length ?? 0,
        dataset: cases.data?.dataset_version ?? 0,
      })}
      actions={actions}
    >
      {body}
      {running && (
        <RunEvalDialog
          owner={{ kind: "agent", id: agent.id, name: agent.name }}
          variant="full"
          onStarted={() => undefined}
          onClose={() => setRunning(false)}
        />
      )}
      {comparing && <CompareModal older={comparing.older} newer={comparing.newer} agentName={agent.name} onClose={() => setComparing(null)} />}
    </PageContainer>
    </>
  );
}

function bannerText(
  b: NonNullable<ReturnType<typeof dipBanner>>,
  t: ReturnType<typeof useTranslations>,
): string {
  const name = (m: BannerMetric) => t(`agentDashboard.banner.names.${m}`);
  const dips = b.drops.map((d) => t("agentDashboard.banner.dipped", { metric: name(d.metric), points: d.points, dataset: b.dataset }));
  const rises = b.rises.map((m, i) => (i === 0 ? name(m) : name(m).toLowerCase()));
  return [...dips, ...(rises.length > 0 ? [t("agentDashboard.banner.up", { metrics: rises.join(t("agentDashboard.banner.and")) })] : [])].join(" ");
}

function Loading({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} style={{ display: "grid", gap: 12, padding: "24px 32px" }}>
      <Skeleton height={28} width={260} />
      <Skeleton height={76} />
      <Skeleton height={220} />
    </div>
  );
}

// The link keeps the browser's default focus ring (no outline override), like the other links on the page.
const backRow: React.CSSProperties = { maxWidth: 1200, margin: "0 auto", padding: "16px 32px 0" };
const backLink: React.CSSProperties = { color: "var(--accent-text)", fontSize: 14, textDecoration: "none" };
const select: React.CSSProperties = {
  padding: "8px 10px",
  borderRadius: 7,
  border: "1px solid var(--border-strong)",
  background: "var(--bg-elevated)",
  color: "var(--text-primary)",
  fontSize: 14,
};
const bannerStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  padding: "10px 14px",
  borderRadius: 8,
  border: "1px solid var(--warn)",
  background: "var(--bg-elevated)",
  color: "var(--text-primary)",
  fontSize: 14,
};
const sectionTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--text-primary)",
};
