/* RunHeader — title, start button, recent runs, view switch, and the PR, commit and totals of the
   run (ui.md, section 3). */
"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Icon } from "@devdigest/ui";
import type { MultiAgentRun } from "@devdigest/shared";
import { formatRunCost, formatRunDuration } from "@/lib/format-run";
import { githubCommitUrl } from "@/lib/github-urls";
import { newReviewHref } from "../../helpers";
import { RecentRuns } from "../RecentRuns";
import { s } from "./styles";

export type ResultsView = "columns" | "tabs";

export function RunHeader({
  repoId,
  run,
  prNumber,
  prTitle,
  headChanged,
  repoFullName,
  view,
  onViewChange,
}: {
  repoId: string;
  run: MultiAgentRun;
  prNumber: number | null;
  /** Null: the PR is not in the list. */
  prTitle: string | null;
  headChanged: boolean;
  repoFullName: string | null;
  view: ResultsView;
  onViewChange: (view: ResultsView) => void;
}) {
  const t = useTranslations("multiAgent");
  const router = useRouter();
  const commit = t("results.commit", { sha: run.head_sha.slice(0, 7) });

  return (
    <header>
      <div style={s.top}>
        <Button kind="primary" size="sm" icon="Play" onClick={() => router.push(newReviewHref(repoId, run))}>
          {t("results.startNew")}
        </Button>
        <h1 style={s.title}>{t("results.title")}</h1>
        <span style={s.quiet}>{t("results.parallel", { count: run.agent_count })}</span>
        <div style={s.right}>
          <RecentRuns repoId={repoId} shownId={run.id} />
          <div role="group" aria-label={t("results.views")} style={s.switch}>
            {(["columns", "tabs"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => onViewChange(v)}
                style={s.view(view === v)}
              >
                {t(`results.${v}`)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={s.meta}>
        <div style={s.pr}>
          {prNumber != null && (
            <Link href={`/repos/${repoId}/pulls/${prNumber}`} style={s.prLink}>
              #{prNumber}
              {prTitle !== null && ` ${prTitle}`}
            </Link>
          )}
          <span style={s.commit}>
            {repoFullName ? (
              <a
                className="mono"
                href={githubCommitUrl(repoFullName, run.head_sha)}
                target="_blank"
                rel="noopener noreferrer"
                style={s.commitLink}
              >
                {commit}
              </a>
            ) : (
              <span className="mono">{commit}</span>
            )}
            {headChanged && (
              <span style={s.changed}>
                <Icon.AlertTriangle size={13} aria-hidden style={{ color: "var(--warn)" }} />
                {t("results.headChanged")}
              </span>
            )}
          </span>
        </div>
        <Totals run={run} />
      </div>
    </header>
  );
}

function Totals({ run }: { run: MultiAgentRun }) {
  const t = useTranslations("multiAgent");
  const finished = run.columns.filter((c) => c.status !== "running");
  const unknown = finished.filter((c) => c.cost_usd === null).length;
  let text: string;
  if (run.status === "running") {
    const known = finished.flatMap((c) => (c.cost_usd === null ? [] : [c.cost_usd]));
    const soFar = known.length > 0 ? known.reduce((sum, cost) => sum + cost, 0) : null;
    text = t("results.runningTotals", {
      done: finished.length,
      count: run.columns.length,
      cost: formatRunCost(soFar),
    });
  } else {
    text = t("results.finishedTotals", {
      count: run.agent_count,
      time: formatRunDuration(run.total_duration_ms),
      cost: formatRunCost(run.total_cost_usd),
    });
  }
  return (
    <span className="tnum" style={s.totals}>
      <Icon.Clock size={13} aria-hidden />
      {unknown > 0 ? `${text} · ${t("results.costUnknown", { count: unknown })}` : text}
    </span>
  );
}
