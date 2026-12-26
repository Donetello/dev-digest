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
import { FindingsFilterBar } from "../FindingsFilterBar";
import { DEFAULT_FINDINGS_FILTER, categoriesOf, type FindingsFilter } from "../FindingsPanel/helpers";
import { findingsByRun } from "../../helpers";
import { s } from "./styles";

interface FindingsTabProps {
  repoId: string;
  prId: string | null;
  /** Ids of the in-flight runs (server-sourced). */
  liveRunIds: string[];
  /** The ones of them whose live log is shown, in a stable order. */
  shownRunIds: string[];
  /** Persisted reviews, newest first — one accordion each. */
  runs: ReviewRecord[];
  prRuns: RunSummary[] | undefined;
  prCommits: PrCommit[];
  onOpenTrace: (id: string) => void;
}

export function FindingsTab({
  repoId,
  prId,
  liveRunIds,
  shownRunIds,
  runs,
  prRuns,
  prCommits,
  onOpenTrace,
}: FindingsTabProps) {
  const t = useTranslations("prReview");
  const cancel = useCancelRun();
  const deleteRun = useDeleteRun(prId);
  const { refreshAfterRun } = useRefreshPrRuns(prId);
  const reviewRunning = liveRunIds.length > 0;
  const allFindings = React.useMemo(() => runs.flatMap((r) => r.findings), [runs]);
  const lethalTrifecta = allFindings.filter((f) => f.kind === "lethal_trifecta");
  // Timeline rows show their run's findings — joined from the loaded reviews by run id.
  const byRun = React.useMemo(() => findingsByRun(runs), [runs]);
  // One filter bar for the whole tab: it filters the findings of every review run below.
  const [chosenFilter, setFilter] = React.useState<FindingsFilter>(DEFAULT_FINDINGS_FILTER);
  // A chosen category whose findings are gone (run deleted, refetch) falls back to "All categories".
  const filter = React.useMemo(
    () =>
      chosenFilter.category != null && !categoriesOf(allFindings).includes(chosenFilter.category)
        ? { ...chosenFilter, category: null }
        : chosenFilter,
    [chosenFilter, allFindings],
  );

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
          {shownRunIds.length < liveRunIds.length && (
            <div role="status" style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>
              {t("runsTab.liveLogCaption", { shown: shownRunIds.length, total: liveRunIds.length })}
            </div>
          )}
          <RunStatus runIds={shownRunIds} onDone={refreshAfterRun} />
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
            repoId={repoId}
            runs={prRuns ?? []}
            commits={prCommits}
            onOpenTrace={onOpenTrace}
            onGoToReview={handleGoToReview}
            onDelete={handleDelete}
            findingsByRun={byRun}
          />
        </div>
      )}

      <SectionLabel
        icon="AlertOctagon"
        right={<span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("runsTab.reviewRunsHint")}</span>}
      >
        {t("runsTab.reviewRuns")}
      </SectionLabel>
      {allFindings.length > 0 && (
        <FindingsFilterBar findings={allFindings} filter={filter} onChange={setFilter} />
      )}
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
            filter={filter}
            onOpenTrace={onOpenTrace}
          />
        ))
      )}
    </section>
  );
}
