/* CiRunsView — /ci-runs: the latest CI runs. New runs are fetched on open, every minute and on Refresh;
   repositories that failed to answer are listed above the table, which keeps the runs it has. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import { CiRunsTable } from "@/components/ci/CiRunsTable/CiRunsTable";
import { PageContainer } from "@/components/page-shell";
import { useCiRefresh, useCiRuns } from "@/lib/hooks/ci";

export function CiRunsView() {
  const t = useTranslations("ci");
  const runs = useCiRuns();
  const refresh = useCiRefresh();

  const failures = refresh.isError
    ? [t("runs.refreshFailed", { message: refresh.error.message })]
    : (refresh.data?.errors ?? []).map((e) => `${e.repo}: ${e.message}`);

  let body: React.ReactNode;
  if (runs.isLoading) {
    body = (
      <div role="status" aria-label={t("runs.loading")} style={{ display: "grid", gap: 10 }}>
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} height={36} />
        ))}
      </div>
    );
  } else if (!runs.data) {
    body = <ErrorState title={t("runs.loadError")} onRetry={() => void runs.refetch()} />;
  } else if (runs.data.runs.length === 0) {
    body = <EmptyState icon="Workflow" title={t("runs.emptyTitle")} body={t("runs.emptyBody")} />;
  } else {
    body = <CiRunsTable runs={runs.data.runs} />;
  }

  return (
    <PageContainer
      title={t("runs.title")}
      subtitle={t("runs.subtitle")}
      actions={
        <Button
          kind="secondary"
          size="sm"
          icon="RefreshCw"
          aria-disabled={refresh.isFetching}
          onClick={() => {
            if (!refresh.isFetching) void refresh.refetch();
          }}
        >
          {refresh.isFetching ? t("runs.refreshing") : t("runs.refresh")}
        </Button>
      }
    >
      {failures.length > 0 && (
        <div role="alert" style={{ marginBottom: 12, fontSize: 13, background: "var(--warn-bg)", borderRadius: 7, padding: "9px 12px" }}>
          {failures.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      {body}
    </PageContainer>
  );
}
