/* MetricsSection — the top of the Evals tab: the running / cancelled / failed line, the metric cards of
   the latest done full run and its summary line; an empty state while the owner has no cases. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState } from "@devdigest/ui";
import type { AgentListItem, EvalRun } from "@devdigest/shared";
import { MetricCards } from "../../../MetricCards/MetricCards";
import { sectionTitle } from "../../styles";
import type { EvalsPanelOwner } from "../../types";
import { summaryLine } from "./helpers";

export interface MetricsRuns {
  runningFull: EvalRun | null;
  lastFull: EvalRun | null;
  latest: EvalRun | null;
  previous: EvalRun | null;
}

export interface MetricsActions {
  onNewCase: () => void;
  onCancelRun: (runId: string) => void;
}

export function MetricsSection({
  owner,
  headerAction,
  hasCases,
  runs,
  agentList,
  actions,
}: {
  owner: EvalsPanelOwner;
  headerAction?: React.ReactNode;
  hasCases: boolean;
  runs: MetricsRuns;
  agentList: readonly AgentListItem[];
  actions: MetricsActions;
}) {
  const t = useTranslations("eval");
  const { runningFull, lastFull, latest, previous } = runs;
  const { onNewCase, onCancelRun } = actions;
  const headingId = React.useId();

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
              {latest ? summaryLine(t, latest, owner, agentList) : t("evalsTab.noRuns")}
            </div>
          )}
        </>
      )}
    </section>
  );
}
