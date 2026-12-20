/* MetricsSection — the top of the Evals tab: the running / cancelled / failed line, the metric cards of
   the latest done full run and its summary line; an empty state while the owner has no cases. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState } from "@devdigest/ui";
import type { AgentListItem, EvalRun } from "@devdigest/shared";
import { formatRunTime, formatUsd } from "../../../helpers";
import { MetricCards } from "../../../MetricCards/MetricCards";
import { sectionTitle } from "../../styles";
import type { EvalsPanelOwner } from "../../types";

export function MetricsSection({
  owner,
  headerAction,
  hasCases,
  runningFull,
  lastFull,
  latest,
  previous,
  agentList,
  onNewCase,
  onCancelRun,
}: {
  owner: EvalsPanelOwner;
  headerAction?: React.ReactNode;
  hasCases: boolean;
  runningFull: EvalRun | null;
  lastFull: EvalRun | null;
  latest: EvalRun | null;
  previous: EvalRun | null;
  agentList: readonly AgentListItem[];
  onNewCase: () => void;
  onCancelRun: (runId: string) => void;
}) {
  const t = useTranslations("eval");
  const headingId = React.useId();

  function summaryLine(run: EvalRun): string {
    const host = agentList.find((a) => a.id === run.host_agent_id);
    return [
      ...(owner.kind === "skill"
        ? [
            t("evalsTab.summary.skillHost", {
              skill: run.skill_version ?? owner.version ?? 0,
              host: host?.name ?? "—",
              version: run.agent_version,
            }),
          ]
        : []),
      t("evalsTab.summary.dataset", { count: run.dataset_version }),
      ...(owner.kind === "agent" ? [t("evalsTab.summary.agent", { count: run.agent_version })] : []),
      run.model,
      t("evalsTab.summary.trials", { count: run.trials }),
      formatUsd(run.cost_usd),
      formatRunTime(run.started_at),
      t("evalsTab.summary.invalid", { count: run.invalid_citations }),
      t("evalsTab.summary.unlabelled", { count: run.unlabelled }),
    ].join(" · ");
  }

  return (
    <section aria-labelledby={headingId} style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h3 id={headingId} style={sectionTitle}>
          {t("evalsTab.metricsTitle")}
        </h3>
        {headerAction}
      </div>

      {!hasCases ? (
        <EmptyState
          icon="FlaskConical"
          title={t("evalsTab.empty.title")}
          body={t("evalsTab.empty.body", { kind: owner.kind })}
          cta={t("evalsTab.newCase")}
          onCta={onNewCase}
        />
      ) : (
        <>
          <div role="status" style={{ display: "grid", gap: 6 }}>
            {runningFull ? (
              <div style={{ display: "flex", alignItems: "center", gap: 12, color: "var(--text-primary)" }}>
                <span>
                  {t("evalsTab.running", {
                    done: runningFull.case_trials_completed,
                    total: runningFull.case_trials_total,
                  })}
                </span>
                <Button kind="secondary" size="sm" onClick={() => onCancelRun(runningFull.id)}>
                  {t("evalsTab.cancelRun")}
                </Button>
              </div>
            ) : lastFull?.status === "cancelled" ? (
              <div style={{ color: "var(--text-primary)" }}>
                {t("evalsTab.cancelled", { done: lastFull.case_trials_completed, total: lastFull.case_trials_total })}
              </div>
            ) : lastFull?.status === "failed" ? (
              <div style={{ color: "var(--text-primary)" }}>{t("evalsTab.failed", { error: lastFull.error ?? "" })}</div>
            ) : null}
          </div>
          <MetricCards latest={latest} previous={previous} />
          {!runningFull && (
            <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              {latest ? summaryLine(latest) : t("evalsTab.noRuns")}
            </div>
          )}
        </>
      )}
    </section>
  );
}
