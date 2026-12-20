/* EvalDashboardView — /eval: one card per agent (latest done full run, sparkline), the latest 20 full runs of
   all agents, and "Run all agents" behind a confirmation. Skip reasons stay on the cards until reload. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Badge, Button, EmptyState, ErrorState, Skeleton, Sparkline } from "@devdigest/ui";
import { EVAL_LIMITS, type EvalDashboardAgent, type EvalRun, type EvalSkipReason } from "@devdigest/shared";
import { PageContainer } from "@/components/page-shell";
import { formatPct, formatRunTime, wholePercent } from "@/components/eval/helpers";
import { useEvalDashboard, useRunAllAgents } from "@/lib/hooks/eval";
import { useToast } from "@/lib/toast";
import { ConfirmDialog } from "@/components/eval/ConfirmDialog/ConfirmDialog";
import { RunStatusCell } from "../RunStatusCell/RunStatusCell";
import { runAllScope } from "../../helpers";

export function EvalDashboardView() {
  const t = useTranslations("eval");
  const dashboard = useEvalDashboard();
  const runAll = useRunAllAgents();
  const toast = useToast();
  const [confirming, setConfirming] = React.useState(false);
  const [skipped, setSkipped] = React.useState<Record<string, EvalSkipReason>>({});

  const agents = dashboard.data?.agents ?? [];
  const scope = runAllScope(agents);

  async function confirmRunAll() {
    setConfirming(false);
    if (runAll.isPending) return;
    try {
      const result = await runAll.mutateAsync();
      setSkipped(Object.fromEntries(result.skipped.map((s) => [s.agent_id, s.reason])));
      toast.success(t("dashboard.toast", { started: result.started.length, skipped: result.skipped.length }));
    } catch {
      // The request failed as a whole: the global mutation handler shows the toast.
    }
  }

  const actions = (
    <Button
      kind="primary"
      icon="Play"
      aria-disabled={runAll.isPending || agents.length === 0}
      style={runAll.isPending || agents.length === 0 ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
      onClick={() => {
        if (!runAll.isPending && agents.length > 0) setConfirming(true);
      }}
    >
      {runAll.isPending ? t("dashboard.running") : t("dashboard.runAll")}
    </Button>
  );

  let body: React.ReactNode;
  if (dashboard.isLoading) {
    body = (
      <div role="status" aria-label={t("dashboard.loading")} style={{ display: "grid", gap: 12 }}>
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} height={84} />
        ))}
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={`r${i}`} height={32} />
        ))}
      </div>
    );
  } else if (dashboard.isError || !dashboard.data) {
    body = <ErrorState title={t("dashboard.loadError")} onRetry={() => void dashboard.refetch()} />;
  } else if (agents.length === 0) {
    body = <NoAgents />;
  } else {
    body = (
      <div style={{ display: "grid", gap: 28 }}>
        <section aria-labelledby="eval-agents-heading" style={{ display: "grid", gap: 12 }}>
          <h2 id="eval-agents-heading" style={sectionTitle}>
            {t("dashboard.agentsHeading")}
          </h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
            {agents.map((a) => (
              <AgentCard key={a.id} agent={a} skipped={skipped[a.id]} />
            ))}
          </ul>
        </section>
        <section aria-labelledby="eval-recent-heading" style={{ display: "grid", gap: 12 }}>
          <h2 id="eval-recent-heading" style={sectionTitle}>
            {t("dashboard.recentHeading")}
          </h2>
          <RecentRuns runs={dashboard.data.recent_runs} />
        </section>
      </div>
    );
  }

  return (
    <PageContainer title={t("dashboard.title")} subtitle={t("dashboard.subtitle")} actions={actions}>
      {body}
      {confirming && (
        <ConfirmDialog
          title={t("dashboard.confirm.title")}
          body={t("dashboard.confirm.body", { ...scope, max: EVAL_LIMITS.maxCasesPerRun })}
          cancelLabel={t("dashboard.confirm.cancel")}
          confirmLabel={t("dashboard.confirm.confirm")}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void confirmRunAll()}
        />
      )}
    </PageContainer>
  );
}

function NoAgents() {
  const t = useTranslations("eval");
  const router = useRouter();
  return (
    <EmptyState
      icon="Cpu"
      title={t("dashboard.emptyAgents.title")}
      body={t("dashboard.emptyAgents.body")}
      cta={t("dashboard.emptyAgents.cta")}
      onCta={() => router.push("/agents")}
    />
  );
}

function AgentCard({ agent, skipped }: { agent: EvalDashboardAgent; skipped?: EvalSkipReason }) {
  const t = useTranslations("eval");
  const run = agent.last_run;
  const done = run?.status === "done" ? run : null;
  const spark = (key: "recall" | "precision" | "grounding_pass_rate") =>
    agent.spark.map((s) => s[key]).filter((v): v is number => v != null);
  return (
    <li style={card}>
      <Link
        href={`/eval/${agent.id}`}
        style={{ display: "grid", gap: 6, color: "var(--text-primary)", textDecoration: "none" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontWeight: 700, fontSize: 15 }}>{agent.name}</span>
          <Badge color="var(--text-secondary)" mono>
            {agent.model}
          </Badge>
          {!agent.enabled && <Badge color="var(--text-secondary)">{t("dashboard.disabled")}</Badge>}
          <span aria-hidden="true" style={{ marginLeft: "auto", fontSize: 18 }}>
            ›
          </span>
        </div>
        {agent.cases_total === 0 ? (
          <span style={muted}>{t("dashboard.noCases")}</span>
        ) : !run ? (
          <span style={muted}>{t("dashboard.noRuns")}</span>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 12, ...muted }}>
              <span>
                {t("dashboard.lastRun", {
                  version: run.agent_version,
                  time: formatRunTime(run.started_at),
                  passed: run.cases_passed,
                  total: run.cases_total,
                })}
              </span>
              {run.status !== "done" && <RunStatusCell run={run} />}
            </div>
            <div className="tnum" style={{ display: "flex", gap: 18, alignItems: "center", fontWeight: 600 }}>
              {(
                [
                  ["recall", "recall", "RECALL"],
                  ["precision", "precision", "PREC"],
                  ["grounding_pass_rate", "citation", "CITE"],
                ] as const
              ).map(([key, label, short]) => (
                <span key={key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span title={t(`common.metrics.${label}`)}>{short}</span> {formatPct(done?.[key])}
                  {spark(key).length >= 2 && (
                    <span aria-hidden="true">
                      <Sparkline data={spark(key)} w={56} />
                    </span>
                  )}
                </span>
              ))}
            </div>
          </>
        )}
      </Link>
      {skipped && (
        <div role="status" style={{ marginTop: 6, fontSize: 13, color: "var(--text-primary)", fontWeight: 600 }}>
          {t("dashboard.skipped", { reason: t(`dashboard.skipReasons.${skipped}`) })}
        </div>
      )}
    </li>
  );
}

function RecentRuns({ runs }: { runs: readonly EvalRun[] }) {
  const t = useTranslations("eval");
  const router = useRouter();
  if (runs.length === 0) return <p style={{ margin: 0, color: "var(--text-secondary)" }}>{t("dashboard.noRunsTable")}</p>;
  const cols = ["agent", "ranAt", "version", "recall", "precision", "citation", "pass"] as const;
  return (
    <div style={{ overflowX: "auto" }}>
      <table aria-label={t("dashboard.tableLabel")} style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c} scope="col" style={th}>
                {t(`dashboard.columns.${c}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.id}
              onClick={() => router.push(`/eval/${r.owner_id}`)}
              style={{ cursor: "pointer", borderTop: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              <td style={td}>
                <Link href={`/eval/${r.owner_id}`} style={{ color: "var(--text-primary)", fontWeight: 600 }}>
                  {r.owner_name}
                </Link>
              </td>
              <td style={td} className="tnum">
                {formatRunTime(r.started_at)}
              </td>
              <td style={td}>v{r.agent_version}</td>
              {(["recall", "precision", "grounding_pass_rate"] as const).map((k) => (
                <td key={k} style={td}>
                  {r.status === "done" ? <Bar value={r[k]} /> : "—"}
                </td>
              ))}
              <td style={td}>
                <RunStatusCell run={r} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Bar({ value }: { value: number | null }) {
  const pct = wholePercent(value);
  return (
    <span className="tnum" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <span aria-hidden="true" style={{ width: 48, height: 6, borderRadius: 3, background: "var(--border)", overflow: "hidden" }}>
        <span style={{ display: "block", width: `${pct ?? 0}%`, height: "100%", background: "var(--accent)" }} />
      </span>
      {formatPct(value)}
    </span>
  );
}

const card: React.CSSProperties = {
  padding: "12px 16px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--bg-elevated)",
};
const muted: React.CSSProperties = { fontSize: 13, color: "var(--text-secondary)" };
const sectionTitle: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  fontWeight: 700,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  color: "var(--text-primary)",
};
const th: React.CSSProperties = { textAlign: "left", padding: "6px 10px", fontSize: 12.5, color: "var(--text-secondary)" };
const td: React.CSSProperties = { padding: "8px 10px", whiteSpace: "nowrap" };
