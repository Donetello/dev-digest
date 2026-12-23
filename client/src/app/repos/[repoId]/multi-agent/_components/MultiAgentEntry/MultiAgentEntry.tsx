/* What the sidebar item opens (ui.md, section 3, "Opening from the sidebar"): find the newest
   multi-agent run of the repository and go on to it, or to Configure run. */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { useRepoNotFound } from "@/lib/repo-context";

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

  const body = () => {
    if (repoNotFound) return <RepoNotFound />;
    if (runs.isError && !runs.isFetching) {
      return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <ErrorState title={t("entry.loadError")} onRetry={() => runs.refetch()} />
          <Link href={`/repos/${repoId}/multi-agent/new`} style={{ textDecoration: "underline", fontSize: 13.5 }}>
            {t("entry.startNew")}
          </Link>
        </div>
      );
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "24px 28px" }}>
        <span role="status" style={{ fontSize: 13, color: "var(--text-secondary)" }}>
          {t("entry.loading")}
        </span>
        <Skeleton height={28} width={360} />
        <Skeleton height={200} />
      </div>
    );
  };

  return <AppShell crumb={[{ label: t("crumb") }]}>{body()}</AppShell>;
}
