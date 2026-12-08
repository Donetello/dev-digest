/* FindingsTab — the "Agent runs" tab of PR detail: live run status, the
   run/commit timeline and one accordion per review run. Owns the run actions
   (cancel, delete, refresh after a run settles); the view passes the data. */
"use client";

import React, { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Icon, Badge, Button, SectionLabel, EmptyState } from "@devdigest/ui";
import type { ReviewRecord, RunSummary, PrCommit } from "@devdigest/shared";
import { useCancelRun, useDeleteRun, useRefreshPrRuns } from "@/lib/hooks/reviews";
import { RunStatus } from "../RunStatus";
import { RunHistory } from "../RunHistory/RunHistory";
import { ReviewRunAccordion } from "../ReviewRunAccordion";
import { s } from "./styles";

interface FindingsTabProps {
  prId: string | null;
  /** Ids of the in-flight runs (server-sourced). */
  liveRunIds: string[];
  /** Persisted reviews, newest first — one accordion each. */
  runs: ReviewRecord[];
  prRuns: RunSummary[] | undefined;
  prCommits: PrCommit[];
  onOpenTrace: (id: string) => void;
}

export function FindingsTab({ prId, liveRunIds, runs, prRuns, prCommits, onOpenTrace }: FindingsTabProps) {
  const t = useTranslations("prReview");
  const cancel = useCancelRun();
  const deleteRun = useDeleteRun(prId);
  const { refreshAfterRun } = useRefreshPrRuns(prId);
  const reviewRunning = liveRunIds.length > 0;
  const lethalTrifecta = runs.flatMap((r) => r.findings).filter((f) => f.kind === "lethal_trifecta");

  const handleCancelAll = () => {
    liveRunIds.forEach((id) => cancel.mutate(id));
  };

  const handleOpenFirstTrace = () => {
    if (liveRunIds[0]) onOpenTrace(liveRunIds[0]);
  };

  const handleDelete = (id: string) => {
    if (window.confirm(t("runsTab.deleteRunConfirm"))) deleteRun.mutate(id);
  };

  // Timeline → Review-runs navigation: clicking an agent name in the timeline
  // opens + scrolls to that run's accordion below. The nonce re-triggers the
  // scroll even when the same run is clicked twice.
  const [target, setTarget] = React.useState<{ runId: string; n: number } | null>(null);
  const handleGoToReview = useCallback((runId: string) => {
    setTarget((p) => ({ runId, n: (p?.n ?? 0) + 1 }));
  }, []);

  return (
    <section>
      {liveRunIds.length > 0 && (
        <div style={s.liveRunSection}>
          <SectionLabel
            icon="Sparkles"
            right={
              <div style={s.cancelActions}>
                <Button kind="danger" size="sm" icon="X" loading={cancel.isPending} onClick={handleCancelAll}>
                  {t("runsTab.cancel")}
                </Button>
                <Button kind="ghost" size="sm" icon="FileText" onClick={handleOpenFirstTrace}>
                  {t("runsTab.openTrace")}
                </Button>
              </div>
            }
          >
            {t("runsTab.liveReview")}
          </SectionLabel>
          {/* When a run settles (done OR failed) refresh the in-flight runs, the
              run history and the reviews, so the result shows without a reload. */}
          <RunStatus runIds={liveRunIds} onDone={refreshAfterRun} />
        </div>
      )}

      {reviewRunning && (
        <div style={s.reviewInProgress}>
          <Icon.RefreshCw size={16} style={{ color: "var(--accent)", animation: "ddspin 1s linear infinite" }} />
          <span style={s.reviewInProgressText}>{t("runsTab.inProgress")}</span>
          <span style={s.reviewInProgressSub}>{t("runsTab.inProgressSub")}</span>
        </div>
      )}

      {lethalTrifecta.length > 0 && (
        <div style={s.lethalTrifecta}>
          <Icon.Shield size={16} style={{ color: "var(--crit)" }} />
          <span style={s.lethalTrifectaTitle}>{t("runsTab.lethalTrifecta")}</span>
          <Badge color="var(--crit)" bg="transparent">
            {t("runsTab.lethalTrifectaCount", { count: lethalTrifecta.length })}
          </Badge>
        </div>
      )}

      {((prRuns && prRuns.length > 0) || prCommits.length > 0) && (
        <div style={s.timelineSection}>
          <SectionLabel
            icon="Activity"
            right={<span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("runsTab.timelineHint")}</span>}
          >
            {t("runsTab.timeline")}
          </SectionLabel>
          <RunHistory
            runs={prRuns ?? []}
            commits={prCommits}
            onOpenTrace={onOpenTrace}
            onGoToReview={handleGoToReview}
            onDelete={handleDelete}
          />
        </div>
      )}

      <SectionLabel
        icon="AlertOctagon"
        right={<span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("runsTab.reviewRunsHint")}</span>}
      >
        {t("runsTab.reviewRuns")}
      </SectionLabel>
      {runs.length === 0 ? (
        reviewRunning ? null : (
          <EmptyState
            icon="Sparkles"
            title={t("runsTab.emptyTitle")}
            body={t("runsTab.emptyBody")}
          />
        )
      ) : (
        prId &&
        runs.map((review, i) => (
          <ReviewRunAccordion
            key={review.id}
            review={review}
            prId={prId}
            defaultOpen={i === 0}
            targetRunId={target?.runId ?? null}
            targetNonce={target?.n ?? 0}
          />
        ))
      )}
    </section>
  );
}
