"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import { type ShellContext } from "@devdigest/ui";
import { useTheme } from "../../../lib/theme";
import { useActiveRepo } from "../../../lib/repo-context";
import { usePulls, useDeleteRepo, useRefreshRepo } from "../../../lib/hooks";
import { ShellLink } from "../ShellLink";
import { activeKeyFor, syncedLabelFor, toShellRepo } from "../helpers";

interface ShellContextOptions {
  onOpenCommandPalette: () => void;
}

/**
 * Assembles the `ShellContext` consumed by AppFrame: active nav key, the repo
 * list/active repo (mapped to the shell shape), theme, PR count, and the repo
 * selection / add / removal actions.
 */
export function useShellContext({ onOpenCommandPalette }: ShellContextOptions): ShellContext {
  const t = useTranslations("shell");
  const tCommon = useTranslations("common");
  const qc = useQueryClient();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { theme, toggle } = useTheme();
  const { repoId, repos, activeRepo, setRepoId } = useActiveRepo();
  const { data: pulls } = usePulls(repoId);
  const deleteRepo = useDeleteRepo();
  const refreshRepo = useRefreshRepo();

  const onSelectRepo = React.useCallback(
    (id: string) => {
      setRepoId(id);
      router.push(`/repos/${id}/pulls`);
    },
    [setRepoId, router],
  );

  // Refresh re-syncs the active repo (fetch + poll), then re-fetches everything on screen.
  const { mutate: refreshMutate } = refreshRepo;
  const onRefresh = React.useCallback(() => {
    if (!repoId) {
      void qc.invalidateQueries();
      return;
    }
    refreshMutate(repoId, { onSettled: () => void qc.invalidateQueries() });
  }, [qc, repoId, refreshMutate]);

  const onAddRepo = React.useCallback(() => router.push("/onboarding"), [router]);

  const onRemoveRepo = React.useCallback(
    (id: string) => {
      const target = repos.find((r) => r.id === id);
      const ok = window.confirm(
        t("removeRepo.confirm", { name: target?.full_name ?? t("removeRepo.fallbackName") }),
      );
      if (!ok) return;
      deleteRepo.mutate(id, {
        onSuccess: () => {
          if (repoId === id) {
            const next = repos.find((r) => r.id !== id);
            router.push(next ? `/repos/${next.id}/pulls` : "/onboarding");
          }
        },
      });
    },
    [repos, repoId, t, deleteRepo, router],
  );

  return React.useMemo<ShellContext>(
    () => ({
      Link: ShellLink,
      activeKey: activeKeyFor(pathname),
      repoId,
      repos: repos.map((r) => toShellRepo(r, syncedLabelFor(r, t, tCommon))),
      activeRepo: activeRepo ? toShellRepo(activeRepo, syncedLabelFor(activeRepo, t, tCommon)) : null,
      theme,
      onToggleTheme: toggle,
      onRefresh,
      onOpenCommandPalette,
      onSelectRepo,
      onAddRepo,
      onRemoveRepo,
      // Sidebar badge = PRs that still NEED review, not the total PR count.
      // 0 → undefined so the badge hides entirely when nothing needs review.
      prCount: pulls?.filter((p) => p.status === "needs_review").length || undefined,
    }),
    [
      pathname,
      repoId,
      repos,
      activeRepo,
      theme,
      toggle,
      onRefresh,
      t,
      tCommon,
      onOpenCommandPalette,
      onSelectRepo,
      onAddRepo,
      onRemoveRepo,
      pulls,
    ],
  );
}
