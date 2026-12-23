"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, Skeleton } from "@devdigest/ui";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { runSummaryParts } from "../../../_components/run-summary";
import { s } from "./styles";

const MAX_ROWS = 10;

/** "Previous runs of this pull request": the newest runs of the chosen PR, each linked (AC-13). */
export function PreviousRuns({ repoId, prId }: { repoId: string; prId: string }) {
  const t = useTranslations("multiAgent");
  const runs = useMultiAgentRuns(repoId, prId);
  const uid = React.useId();

  return (
    <section style={s.root} aria-labelledby={`${uid}-title`}>
      <h3 id={`${uid}-title`} style={s.title}>
        {t("configure.previous")}
      </h3>
      {runs.data ? (
        runs.data.length === 0 ? (
          <p style={s.muted}>{t("configure.noPrevious")}</p>
        ) : (
          <ul style={s.list}>
            {runs.data.slice(0, MAX_ROWS).map((run) => (
              <li key={run.id} style={s.row}>
                <span id={`${uid}-${run.id}`} style={s.summary}>
                  {runSummaryParts(run, t).join(" · ")}
                </span>
                <Link
                  href={`/repos/${repoId}/multi-agent/${run.id}`}
                  aria-describedby={`${uid}-${run.id}`}
                  style={s.link}
                >
                  {t("configure.viewResults")}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : runs.isError ? (
        <div style={s.row}>
          <span role="alert">{t("configure.previousError")}</span>
          <Button kind="secondary" size="sm" icon="RefreshCw" onClick={() => runs.refetch()}>
            {t("picker.retry")}
          </Button>
        </div>
      ) : (
        <>
          <span role="status" style={s.muted}>
            {t("configure.previousLoading")}
          </span>
          <Skeleton height={18} />
        </>
      )}
    </section>
  );
}
