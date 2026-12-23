/* Results of one multi-agent run — /repos/:repoId/multi-agent/:id (ui.md, sections 3-6): the page's
   data and frame. `RunContent` shows the state of the request, `LoadedRun` the results. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { usePulls } from "@/lib/hooks/core";
import { useMultiAgentRun } from "@/lib/hooks/multi-agent";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { PrContextProvider } from "../../../../_components/pr-context";
import { RunContent } from "./RunContent";

export function MultiRunView({ repoId, runId }: { repoId: string; runId: string }) {
  const t = useTranslations("multiAgent");
  const repoNotFound = useRepoNotFound(repoId);
  const { repos } = useActiveRepo();
  const query = useMultiAgentRun(runId);
  const pulls = usePulls(repoId);
  const run = query.data;

  const pull = pulls.data?.find((p) => p.id === run?.pr_id);
  const prNumber = run?.pr_number ?? pull?.number ?? null;
  const repoFullName = repos.find((r) => r.id === repoId)?.full_name ?? null;
  const crumb = [
    { label: t("crumb"), href: `/repos/${repoId}/multi-agent` },
    ...(prNumber != null ? [{ label: `#${prNumber}` }] : []),
  ];

  return (
    <AppShell crumb={crumb}>
      {/* File links lead to the commit the agents reviewed, not to the PR's newest one. */}
      <PrContextProvider repoFullName={repoFullName} headSha={run?.head_sha}>
        {repoNotFound ? (
          <RepoNotFound />
        ) : (
          <RunContent
            repoId={repoId}
            query={query}
            pull={pull}
            prNumber={prNumber}
            repoFullName={repoFullName}
          />
        )}
      </PrContextProvider>
    </AppShell>
  );
}
