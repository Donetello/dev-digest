/** Pure helpers for AppShell. */

import type { RepoSummary } from "@devdigest/ui";
import { compactAge } from "../../lib/format-date";
import type { Repo } from "../../lib/types";

/** Map a lib `Repo` to the `RepoSummary` shape the AppFrame shell context expects. */
export function toShellRepo(r: Repo, syncedLabel: string): RepoSummary {
  return {
    id: r.id,
    full_name: r.full_name,
    default_branch: r.default_branch,
    syncedLabel,
  };
}

/** Derive the active sidebar key from the current pathname. */
export function activeKeyFor(pathname: string): string {
  if (pathname.startsWith("/settings")) return "settings";
  if (pathname.includes("/multi-agent")) return "multi-agent";
  if (pathname.includes("/onboarding-tour")) return "onboarding-tour";
  if (pathname.includes("/context")) return "context";
  if (pathname.includes("/conventions")) return "conventions";
  if (pathname.includes("/pulls")) return "pulls";
  if (pathname.startsWith("/skills")) return "skills";
  if (pathname.startsWith("/agents")) return "agents";
  if (pathname.startsWith("/eval")) return "eval";
  if (pathname.startsWith("/memory")) return "memory";
  if (pathname.startsWith("/agent-performance")) return "agent-performance";
  if (pathname.startsWith("/ci-runs")) return "ci-runs";
  return "";
}

/** "synced 2m ago" / "not synced" label for the repo switcher, from `last_polled_at`. */
export function syncedLabelFor(
  r: Repo,
  t: (key: "repo.synced" | "repo.notSynced", values?: { ago: string }) => string,
  tAgo: (key: "time.ago", values: { age: string }) => string,
): string {
  const age = compactAge(r.last_polled_at);
  return age ? t("repo.synced", { ago: tAgo("time.ago", { age }) }) : t("repo.notSynced");
}
