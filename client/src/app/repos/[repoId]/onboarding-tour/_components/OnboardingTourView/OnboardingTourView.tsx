/* OnboardingTourView — /repos/:repoId/onboarding-tour. The five-part tour of a repository: the header, the contents,
   the notices and the cards, or the state that explains why there is no tour yet. The state comes from one
   endpoint that is polled (A-17); the generation itself runs on the server. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import {
  useGenerateTour,
  useOnboardingTour,
  useRefreshRepo,
  useRepoIntelStatus,
  useRepos,
  useResyncThenRefresh,
} from "@/lib/hooks";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { tourNotices } from "../../tour-texts";
import { buildTourMarkdown } from "../../tour-markdown";
import { TourCards, HEADER_COPY_MS } from "../TourCards";
import { TourContents } from "../TourContents";
import { TourHeader } from "../TourHeader";
import { TourNotices } from "../TourNotices";
import { TourStates, type TourStateKind } from "../TourStates";
import { useCopy } from "../useCopy";
import { s } from "./styles";
import { useCardNavigation } from "./useCardNavigation";

export function OnboardingTourView({ repoId }: { repoId: string }) {
  const t = useTranslations("onboardingTour");
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const known = repoNotFound ? null : repoId;
  const query = useOnboardingTour(known);
  const generate = useGenerateTour(repoId);
  const refresh = useRefreshRepo();
  const intel = useRepoIntelStatus(known);
  // The same query as the shell's: used here to know that it failed and to ask again; only when there is no repository.
  const repos = useRepos({ enabled: !activeRepo });
  const [resyncFinished, setResyncFinished] = React.useState(false);
  // The old resync texts are hidden once a generation started, until the next resync starts.
  const [resyncNotesGone, setResyncNotesGone] = React.useState(false);
  const resync = useResyncThenRefresh(repoId, !repoNotFound, () => setResyncFinished(true));
  const share = useCopy(HEADER_COPY_MS);
  const markdown = useCopy(HEADER_COPY_MS);

  const state = query.data;
  const tour = state?.tour ?? null;
  const nav = useCardNavigation(tour !== null);
  const repoFullName = activeRepo?.full_name ?? repoId;
  const crumb = [{ label: repoFullName, mono: true }, { label: t("breadcrumb") }];

  // The region for a screen reader stands from the first render; only its text changes.
  const generating = state?.generating === true;
  const failed = state?.last_failure != null;
  const wasGenerating = React.useRef<boolean | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const hasState = state !== undefined;
  const hasTour = tour !== null;
  React.useEffect(() => {
    if (!hasState) return;
    const before = wasGenerating.current;
    wasGenerating.current = generating;
    if (generating) {
      setResyncFinished(false);
      setResyncNotesGone(true);
    }
    // With a tour the region around Regenerate says "Regenerating…"; without one there is no such button.
    if (before === false && generating) setAnnouncement(hasTour ? "" : t("announce.generationStarted"));
    if (before === true && !generating) setAnnouncement(t(failed ? "announce.generationFailed" : "announce.generationReady"));
  }, [hasState, hasTour, generating, failed, t]);

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const cloneAgain = () => refresh.mutate(repoId);
  // The names and links need `full_name`. While the list of repositories loads the page waits; when it failed
  // (or the tour query failed) the page shows the error with Retry, which asks for both again.
  const kind: TourStateKind | null =
    query.isLoading
      ? "loading"
      : !state
        ? "error"
        : !activeRepo
          ? repos.isError
            ? "error"
            : "loading"
          : tour
            ? null
            : state.repo_state === "cloning"
              ? "cloning"
              : state.repo_state === "clone_failed"
                ? "cloneFailed"
                : state.generating
                  ? "generating"
                  : "empty";

  const notices = state && (
    <TourNotices
      repoFullName={repoFullName}
      state={state}
      notices={tourNotices(state, t)}
      resync={{
        ready: intel.data !== undefined,
        running: resync.running,
        timedOut: resync.timedOut && !resyncNotesGone,
        finished: resyncFinished && !resyncNotesGone,
        onStart: () => {
          setResyncFinished(false);
          setResyncNotesGone(false);
          resync.start();
        },
      }}
      onCloneAgain={cloneAgain}
    />
  );
  const header = state && (
    <TourHeader
      repoFullName={repoFullName}
      state={state}
      regenerateBlocked={state.generating || state.repo_state !== "ready" || generate.isPending}
      onRegenerate={() => generate.mutate()}
      onShare={() => void share.copy(window.location.href.split("#")[0] ?? "")}
      shareState={share.state}
      onCopyMarkdown={() => void markdown.copy(buildTourMarkdown({ state, repoFullName }, t))}
      markdownState={markdown.state}
    />
  );

  return (
    <AppShell crumb={crumb}>
      <div style={s.page}>
        <div role="status" data-testid="tour-announcer" style={s.announcer}>
          {announcement}
        </div>
        {kind === null && state && tour ? (
          <div className="tour-layout">
            <aside className="tour-aside">
              <TourContents onSelect={nav.select} enabled />
            </aside>
            <div style={s.main}>
              {header}
              {notices}
              <TourCards tour={tour} repoFullName={repoFullName} open={nav.open} onToggle={nav.toggle} />
            </div>
          </div>
        ) : (
          <>
            {kind !== "loading" && kind !== "error" && header}
            {kind !== "loading" && kind !== "error" && notices}
            <TourStates
              kind={kind ?? "loading"}
              repoFullName={repoFullName}
              onRetry={() => {
                void query.refetch();
                // The names and links come from the list of repositories: ask for it again too.
                if (!activeRepo) void repos.refetch();
              }}
              onGenerate={() => generate.mutate()}
              generatePending={generate.isPending}
              onCloneAgain={cloneAgain}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
