/* ProjectContextView — /repos/:repoId/context?path=. The repository's own documents (specs/, docs/,
   insights/) read from the HEAD commit: a filterable list on the left, the selected one formatted on
   the right. View-only; Re-index asks the server to sync and reads the list again when it ends. */
"use client";

import React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, EmptyState, Skeleton } from "@devdigest/ui";
import { AppShell } from "@/components/app-shell";
import { RepoNotFound } from "@/components/repo-not-found";
import { invalidateProjectContext, useContextDocuments } from "@/lib/hooks/project-context";
import { useResyncThenRefresh } from "@/lib/hooks/resync-then-refresh";
import { useActiveRepo, useRepoNotFound } from "@/lib/repo-context";
import { useQueryClient } from "@tanstack/react-query";
import { DocumentList } from "../DocumentList";
import { DocumentPane } from "../DocumentPane";
import { s } from "./styles";

export function ProjectContextView({ repoId }: { repoId: string }) {
  const t = useTranslations("context");
  const router = useRouter();
  const pathname = usePathname();
  const requested = useSearchParams().get("path");
  const qc = useQueryClient();
  const { activeRepo } = useActiveRepo();
  const repoNotFound = useRepoNotFound(repoId);
  const list = useContextDocuments(repoNotFound ? null : repoId);
  const [query, setQuery] = React.useState("");
  const [finished, setFinished] = React.useState(false);

  // The end of a sync, and a timeout too (the files move before the code is re-indexed), reads the list again.
  const resync = useResyncThenRefresh(
    repoId,
    !repoNotFound,
    () => {
      setFinished(true);
      void invalidateProjectContext(qc);
    },
    { onTimeout: () => void invalidateProjectContext(qc) },
  );

  const repoName = activeRepo?.full_name ?? t("repoFallback");
  const crumb = [{ label: repoName, mono: true }, { label: t("title") }];

  if (repoNotFound) {
    return (
      <AppShell crumb={crumb}>
        <RepoNotFound />
      </AppShell>
    );
  }

  const data = list.data;
  const documents = data?.documents ?? [];
  const state = list.isLoading ? "loading" : list.isError || !data ? "error" : data.status === "not_cloned" ? "not_cloned" : "ready";
  const selected = requested ?? documents[0]?.path ?? null;
  const reindex = () => {
    setFinished(false);
    resync.start();
  };
  const select = (path: string) => router.replace(`${pathname}?path=${encodeURIComponent(path)}`);

  return (
    <AppShell crumb={crumb}>
      <div style={s.layout}>
        <DocumentList
          state={state}
          documents={documents}
          commit={data?.commit ?? null}
          tokensTotal={data?.tokens_total ?? 0}
          selected={selected}
          onSelect={select}
          query={query}
          onQuery={(q) => {
            setFinished(false); // a later change of the filter shows the count again
            setQuery(q);
          }}
          running={resync.running}
          reindexBlocked={state === "not_cloned"}
          onReindex={reindex}
          timedOut={resync.timedOut}
          finished={finished}
          onRetry={() => void list.refetch()}
        />
        <div style={s.right}>
          {state === "loading" && (
            <div aria-label={t("loading")} style={{ width: "100%", padding: 24 }}>
              <Skeleton height={22} width="40%" />
              <Skeleton height={14} style={{ marginTop: 14 }} />
              <Skeleton height={14} style={{ marginTop: 10 }} />
            </div>
          )}
          {state === "not_cloned" && (
            <div style={s.empty}>
              <EmptyState icon="Folder" title={t("notCloned.title")} body={t("notCloned.body")} />
            </div>
          )}
          {state === "ready" && documents.length === 0 && (
            <div style={s.empty}>
              <EmptyState icon="Folder" title={t("empty.title")} body={t("empty.body")} />
              <div style={{ ...s.action, textAlign: "center" }}>
                <Button
                  kind="secondary"
                  icon="RefreshCw"
                  aria-disabled={resync.running || undefined}
                  onClick={() => {
                    if (!resync.running) reindex();
                  }}
                >
                  {resync.running ? t("reindexing") : t("reindex")}
                </Button>
              </div>
            </div>
          )}
          {state === "ready" && documents.length > 0 && selected && (
            <div style={{ width: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>
              <DocumentPane
                key={selected}
                repoId={repoId}
                path={selected}
                inList={documents.some((d) => d.path === selected)}
              />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
