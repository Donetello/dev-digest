"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import type { PrMeta } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import type { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { newReviewHref } from "../../helpers";
import { LoadedRun } from "./LoadedRun";
import { StartNewButton } from "./StartNewButton";
import { s } from "./styles";

/** The state of the run's request: not found, failed, loading, without results, or the results. */
export function RunContent({
  repoId,
  query,
  pull,
  prNumber,
  repoFullName,
}: {
  repoId: string;
  query: ReturnType<typeof useMultiAgentRun>;
  pull: PrMeta | undefined;
  prNumber: number | null;
  repoFullName: string | null;
}) {
  const t = useTranslations("multiAgent");
  const run = query.data;

  if (!run) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <div style={s.center}>
          <p style={s.centerText}>{t("results.notFound")}</p>
          <StartNewButton href={newReviewHref(repoId)} />
        </div>
      );
    }
    if (query.isError) return <ErrorState title={t("results.loadError")} onRetry={() => query.refetch()} />;
    return (
      <div style={s.loading}>
        <span role="status" style={s.quiet}>
          {t("results.loading")}
        </span>
        <Skeleton height={28} width={360} />
        <div style={s.skeletonColumns}>
          <Skeleton height={220} />
          <Skeleton height={220} />
          <Skeleton height={220} />
        </div>
      </div>
    );
  }

  if (run.columns.length === 0) {
    return (
      <div style={s.center}>
        <p style={s.centerText}>{t("results.allDeleted")}</p>
        <StartNewButton href={newReviewHref(repoId, run)} />
      </div>
    );
  }

  return (
    <>
      {query.isError && (
        <div role="alert" style={s.stale}>
          <span>{t("results.refreshError")}</span>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => query.refetch()}>
            {t("results.retry")}
          </Button>
        </div>
      )}
      <LoadedRun repoId={repoId} run={run} pull={pull} prNumber={prNumber} repoFullName={repoFullName} />
    </>
  );
}
