/* PR Detail — /repos/:repoId/pulls/:number. F2 shell extended by A2 with:
   - Findings panel (VerdictBanner + FindingCards)
   - RunReviewDropdown (run all / a specific agent) + live SSE RunStatus
   - Basic file-by-file diff viewer in the Files tab
   Tab state lives in query (?tab). */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Skeleton, ErrorState } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { usePullDetail, usePulls } from "@/lib/hooks";
import { usePrReviews, usePrActiveRuns, usePrRuns, useRefreshPrRuns } from "@/lib/hooks/reviews";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { ApiError } from "@/lib/api";
import { githubPrUrl } from "@/lib/github-urls";
import { PrContextProvider } from "../../pr-context";
import { PrDetailHeader } from "../PrDetailHeader";
import { OverviewTab } from "../OverviewTab";
import { IntentCard } from "../IntentCard";
import { PrBriefCard } from "../PrBriefCard";
import { BlastRadiusCard } from "../BlastRadiusCard";
import { FindingsTab } from "../FindingsTab";
import { DiffTab } from "../DiffTab";
import { RunTraceDrawer } from "../RunTraceDrawer";
import { TAB_RUNS } from "../../constants";
import { latestFindingsPerAgent, readFileTarget, resolveTab } from "../../helpers";
import { useBriefJump } from "./useBriefJump";
import { useElementHeight } from "./useElementHeight";
import { s, type WithCssVars } from "./styles";

export function PrDetailView({ repoId, number }: { repoId: string; number: string }) {
  const t = useTranslations("prReview");
  const search = useSearchParams();
  const router = useRouter();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  // The route is keyed by PR number, but every PR API is keyed by the row's
  // uuid — resolve number → uuid via the (cached) pulls list before fetching.
  const { data: pulls, isLoading: pullsLoading } = usePulls(repoId);
  const prId = pulls?.find((p) => p.number === Number(number))?.id ?? null;
  const { data: pr, isLoading: detailLoading, isError, error, refetch } = usePullDetail(prId);

  const isLoading = pullsLoading || (prId != null && detailLoading);
  const { data: reviews } = usePrReviews(prId);
  // Group headers on Files changed stick right under the (variable-height) PR header.
  const [headerEl, setHeaderEl] = React.useState<HTMLDivElement | null>(null);
  const headerHeight = useElementHeight(headerEl);

  // Live run tracking is SERVER-SOURCED (agent_runs status='running'): survives
  // navigation AND reload, and self-clears via polling when runs finish.
  // Both run queries are subscribed here (not in the Findings tab) so they stay
  // loaded and keep polling while another tab is shown.
  const { data: activeRuns } = usePrActiveRuns(prId);
  const { data: prRuns } = usePrRuns(prId);
  const { refreshActiveRuns } = useRefreshPrRuns(prId);
  const liveRunIds = (activeRuns ?? []).map((r) => r.run_id);

  // ?tab=findings (or the design's "runs") → Agent runs; resolveTab maps aliases.
  const tab = resolveTab(search.get("tab"));
  const traceRunId = search.get("trace");
  // A press on a file of the PR brief opens it in Files changed; Back returns to the same place (AC-41, AC-54).
  const jump = useBriefJump({ files: pr?.files ?? [], repoId, number, tab });
  const setParam = (key: string, val: string | null) => {
    const sp = new URLSearchParams(search.toString());
    if (val == null) sp.delete(key);
    else sp.set(key, val);
    router.replace(`/repos/${repoId}/pulls/${number}${sp.toString() ? `?${sp.toString()}` : ""}`);
  };
  // A tab change by the user leaves the file and the line out of the address (EC-31) and forgets the way back.
  const setTab = (next: string) => {
    jump.discard();
    const sp = new URLSearchParams(search.toString());
    sp.set("tab", next);
    sp.delete("file");
    sp.delete("line");
    router.replace(`/repos/${repoId}/pulls/${number}?${sp.toString()}`);
  };
  // The file a press in the brief (or a shared address) names; a new object only when the address changes.
  const fileParam = search.get("file");
  const lineParam = search.get("line");
  const fileTarget = React.useMemo(
    () => readFileTarget({ get: (name) => (name === "file" ? fileParam : lineParam) }),
    [fileParam, lineParam],
  );

  // Reviews come newest-first; each is its own run (grouped into accordions).
  const runs = reviews ?? [];
  // Diff markers: only each agent's newest review, whose lines match the current head.
  const diffFindings = React.useMemo(() => latestFindingsPerAgent(reviews ?? []), [reviews]);
  // The "Agent runs" tab counts runs (every agent_runs row), not findings.
  const runsCount = prRuns?.length ?? runs.length;
  // Trace drawer: a run that is still in flight streams its live log and can be stopped.
  const traceRunning = traceRunId != null && liveRunIds.includes(traceRunId);
  const traceReview = traceRunId ? runs.find((r) => r.run_id === traceRunId) : undefined;
  const traceRanAt =
    (traceRunId ? prRuns?.find((r) => r.run_id === traceRunId)?.ran_at : null) ?? traceReview?.created_at ?? null;

  const repoName = activeRepo?.full_name ?? repoId;
  // The real "owner/repo" (null until the repo is loaded) — used to build
  // github.com deep-links for the header and finding file references.
  const repoFullName = activeRepo?.full_name ?? null;
  const crumb = [
    { label: repoName, mono: true, href: `/repos/${repoId}/pulls` },
    { label: t("list.breadcrumb"), href: `/repos/${repoId}/pulls` },
    { label: `#${number}`, mono: true },
  ];

  // Stale/unknown :repoId → friendly empty state instead of a 404 error.
  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  if (isLoading) {
    return (
      <AppShell crumb={crumb}>
        <div style={s.loading}>
          <Skeleton height={28} width={420} />
          <Skeleton height={16} width={300} />
          <Skeleton height={200} />
        </div>
      </AppShell>
    );
  }

  if (isError || !pr) {
    return (
      <AppShell crumb={crumb}>
        <ErrorState
          fullScreen
          title={t("detail.loadErrorTitle")}
          body={error instanceof ApiError ? error.message : t("detail.loadErrorBody", { number })}
          onRetry={() => refetch()}
        />
      </AppShell>
    );
  }

  const contentStyle: WithCssVars = { ...s.content, "--pr-header-h": `${headerHeight}px` };

  return (
    <AppShell crumb={crumb}>
      <PrContextProvider repoFullName={repoFullName} headSha={pr.head_sha}>
        <PrDetailHeader
          ref={setHeaderEl}
          pr={pr}
          prId={prId}
          tab={tab}
          runsCount={runsCount}
          githubUrl={repoFullName ? githubPrUrl(repoFullName, pr.number) : null}
          onSetTab={setTab}
          onRunStart={() => setTab(TAB_RUNS)}
          onRunsStarted={refreshActiveRuns}
        />

        <div style={contentStyle}>
          {tab === "overview" && (
            <OverviewTab
              prBody={pr.body}
              brief={
                <PrBriefCard prId={prId} openRisk={jump.openRisk} onToggleRisk={jump.setOpenRisk} onOpenFile={jump.open} />
              }
              intent={<IntentCard prId={prId} />}
              blast={<BlastRadiusCard prId={prId} repoId={repoId} />}
            />
          )}

          {tab === TAB_RUNS && (
            <FindingsTab
              prId={prId}
              liveRunIds={liveRunIds}
              runs={runs}
              prRuns={prRuns}
              prCommits={pr.commits}
              onOpenTrace={(id) => setParam("trace", id)}
            />
          )}

          {tab === "diff" && (
            <DiffTab
              prId={prId}
              filesCount={pr.files_count}
              files={pr.files}
              canComment={pr.status === "open"}
              findings={diffFindings}
              reviewed={runs.length > 0}
              target={fileTarget}
            />
          )}
        </div>

        {prId && traceRunId && (
          <RunTraceDrawer
            runId={traceRunId}
            prNumber={pr.number}
            findings={traceReview?.findings ?? []}
            agentName={
              traceReview?.agent_name ?? prRuns?.find((r) => r.run_id === traceRunId)?.agent_name ?? null
            }
            ranAt={traceRanAt}
            running={traceRunning}
            onClose={() => setParam("trace", null)}
          />
        )}
      </PrContextProvider>
    </AppShell>
  );
}
