/* Results of one multi-agent run — /repos/:repoId/multi-agent/:id (ui.md, sections 3-6). The view,
   the agent, the finding and the open trace live in the address; its values are only compared with
   the loaded run. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { ApiError } from "@/lib/api";
import { usePulls } from "@/lib/hooks/core";
import { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useRefreshPrRuns } from "@/lib/hooks/reviews";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { PrContextProvider } from "../../../../_components/pr-context";
import { RunTraceDrawer } from "../../../../_components/RunTraceDrawer";
import { alsoFlaggedBy, newReviewHref, resultsHref, toFindingRecord, type ResultsParams } from "../../helpers";
import { ColumnsView } from "../ColumnsView";
import { Disagreements } from "../Disagreements";
import { RunHeader, type ResultsView } from "../RunHeader";
import { TabsView } from "../TabsView";
import { useStatusChanges } from "./useStatusChanges";
import { s } from "./styles";

export function MultiRunView({ repoId, runId }: { repoId: string; runId: string }) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const router = useRouter();
  const search = useSearchParams();
  const repoNotFound = useRepoNotFound(repoId);
  const { repos } = useActiveRepo();
  const query = useMultiAgentRun(runId);
  const pulls = usePulls(repoId);
  const run = query.data;
  const { refreshAfterRun } = useRefreshPrRuns(run?.pr_id);
  const [announcement, setAnnouncement] = React.useState("");
  const [openRequest, setOpenRequest] = React.useState(0);
  const fallbackName = tReview("reviewRun.agentFallback");

  useStatusChanges(run?.columns, (changed, before) => {
    // The PR page's runs and findings are stale once an agent has ended.
    if (changed.some((c) => before.get(c.run_id) === "running")) refreshAfterRun();
    setAnnouncement(
      changed
        .map((c) =>
          t("results.statusChanged", { agent: c.agent_name ?? fallbackName, status: t(`status.${c.status}`) }),
        )
        .join(". "),
    );
  });

  const view: ResultsView = search.get("view") === "tabs" ? "tabs" : "columns";
  const address: ResultsParams = {
    view,
    agent: search.get("agent"),
    finding: search.get("finding"),
    trace: search.get("trace"),
  };
  const setAddress = (patch: ResultsParams) =>
    router.replace(resultsHref(repoId, runId, { ...address, ...patch }), { scroll: false });

  const openFinding = (agent: string, finding: string) => {
    setOpenRequest((n) => n + 1);
    setAddress({ view: "tabs", agent, finding });
  };
  // Only a run of the shown multi-agent run can be traced.
  const traced = run?.columns.find((c) => c.run_id === address.trace);

  const pull = pulls.data?.find((p) => p.id === run?.pr_id);
  const prNumber = run?.pr_number ?? pull?.number ?? null;
  const repoFullName = repos.find((r) => r.id === repoId)?.full_name ?? null;
  const crumb = [
    { label: t("crumb"), href: `/repos/${repoId}/multi-agent` },
    ...(prNumber != null ? [{ label: `#${prNumber}` }] : []),
  ];

  const startNew = (href: string) => (
    <Button kind="primary" icon="Play" onClick={() => router.push(href)}>
      {t("results.startNew")}
    </Button>
  );

  const body = () => {
    if (repoNotFound) return <RepoNotFound />;
    if (!run) {
      if (query.error instanceof ApiError && query.error.status === 404) {
        return (
          <div style={s.center}>
            <p style={s.centerText}>{t("results.notFound")}</p>
            {startNew(newReviewHref(repoId))}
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
          {startNew(newReviewHref(repoId, run))}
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
        <RunHeader
          repoId={repoId}
          run={run}
          prNumber={prNumber}
          prTitle={pull?.title ?? null}
          headChanged={run.head_changed || (!!pull && pull.head_sha !== run.head_sha)}
          repoFullName={repoFullName}
          view={view}
          onViewChange={(next) => setAddress({ view: next })}
        />
        <span role="status" style={s.hidden}>
          {announcement}
        </span>
        {view === "tabs" ? (
          <TabsView
            run={run}
            alsoFlagged={alsoFlaggedBy(run, fallbackName)}
            agent={address.agent ?? null}
            finding={address.finding ?? null}
            openRequest={openRequest}
            onChooseAgent={(agent) => setAddress({ agent, finding: null })}
            onOpenTrace={(trace) => setAddress({ trace })}
          />
        ) : (
          <ColumnsView
            run={run}
            alsoFlagged={alsoFlaggedBy(run, fallbackName)}
            onOpenFinding={openFinding}
            onOpenTrace={(trace) => setAddress({ trace })}
          />
        )}
        <Disagreements run={run} onOpenFinding={openFinding} />
        {traced && (
          <RunTraceDrawer
            key={traced.run_id}
            runId={traced.run_id}
            agentName={traced.agent_name ?? fallbackName}
            prNumber={prNumber}
            findings={(traced.findings ?? []).map(toFindingRecord)}
            ranAt={run.ran_at}
            running={traced.status === "running"}
            onClose={() => setAddress({ trace: null })}
          />
        )}
      </>
    );
  };

  return (
    <AppShell crumb={crumb}>
      {/* File links lead to the commit the agents reviewed, not to the PR's newest one. */}
      <PrContextProvider repoFullName={repoFullName} headSha={run?.head_sha}>
        {body()}
      </PrContextProvider>
    </AppShell>
  );
}
