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
  const [resyncFinished, setResyncFinished] = React.useState(false);
  const resync = useResyncThenRefresh(repoId, !repoNotFound, () => setResyncFinished(true));
  const share = useCopy(HEADER_COPY_MS);
  const markdown = useCopy(HEADER_COPY_MS);

  const state = query.data;
  const tour = state?.tour ?? null;
  const nav = useCardNavigation(tour !== null);
  const repoFullName = activeRepo?.full_name ?? repoId;
  const crumb = [{ label: repoFullName, mono: true }, { label: t("breadcrumb") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const cloneAgain = () => refresh.mutate(repoId);
  const kind: TourStateKind | null =
    !activeRepo || query.isLoading
      ? "loading"
      : !state
        ? "error"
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
        timedOut: resync.timedOut,
        finished: resyncFinished,
        onStart: () => {
          setResyncFinished(false);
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
              onRetry={() => void query.refetch()}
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
