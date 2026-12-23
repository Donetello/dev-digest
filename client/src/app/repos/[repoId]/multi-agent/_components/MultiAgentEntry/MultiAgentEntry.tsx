/* What the sidebar item opens (ui.md, section 3, "Opening from the sidebar"): find the newest
   multi-agent run of the repository and go on to it, or to Configure run. */
"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { useRepoNotFound } from "@/lib/repo-context";
import { EntryBody } from "./EntryBody";

export function MultiAgentEntry({ repoId }: { repoId: string }) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  const repoNotFound = useRepoNotFound(repoId);
  const runs = useMultiAgentRuns(repoId);

  // The decision waits for the request of this visit, not for a cached list.
  const answered = runs.isFetchedAfterMount && !runs.isFetching && !runs.isError;
  const newest = runs.data?.[0];
  const target =
    !repoNotFound && answered && runs.data
      ? `/repos/${repoId}/multi-agent/${newest ? newest.id : "new"}`
      : null;

  React.useEffect(() => {
    // replace, not push: "back" leads to the page before this one.
    if (target) router.replace(target);
  }, [target, router]);

  return (
    <AppShell crumb={[{ label: t("crumb") }]}>
      {repoNotFound ? (
        <RepoNotFound />
      ) : (
        <EntryBody repoId={repoId} failed={runs.isError && !runs.isFetching} onRetry={() => runs.refetch()} />
      )}
    </AppShell>
  );
}
