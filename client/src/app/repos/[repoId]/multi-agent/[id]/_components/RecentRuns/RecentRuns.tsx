/* RecentRuns — the menu with the newest multi-agent runs of the repository (ui.md, section 3).
   The list is asked for when the menu opens. */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Icon, Skeleton } from "@devdigest/ui";
import { useMultiAgentRuns } from "@/lib/hooks/multi-agent";
import { Popover } from "../../../../_components/Popover";
import { runSummaryParts } from "../../../_components/run-summary";
import { resultsHref } from "../../helpers";
import { s } from "./styles";

const MAX_ROWS = 10;

export function RecentRuns({ repoId, shownId }: { repoId: string; shownId: string }) {
  const t = useTranslations("multiAgent");
  return (
    <Popover
      label={t("results.recent")}
      align="right"
      width={420}
      trigger={(props) => (
        <button type="button" {...props} style={s.trigger}>
          {t("results.recent")}
          <Icon.ChevronDown size={14} aria-hidden />
        </button>
      )}
    >
      {(close) => <RunList repoId={repoId} shownId={shownId} onChoose={close} />}
    </Popover>
  );
}

function RunList({ repoId, shownId, onChoose }: { repoId: string; shownId: string; onChoose: () => void }) {
  const t = useTranslations("multiAgent");
  const runs = useMultiAgentRuns(repoId);

  if (!runs.data) {
    if (runs.isError) {
      return (
        <div style={s.state}>
          <span role="alert">{t("results.recentError")}</span>
          <button type="button" style={s.trigger} onClick={() => runs.refetch()}>
            {t("results.retry")}
          </button>
        </div>
      );
    }
    return (
      <div style={s.state}>
        <span>{t("results.recentLoading")}</span>
        <Skeleton height={18} />
      </div>
    );
  }
  if (runs.data.length === 0) return <div style={s.state}>{t("results.recentEmpty")}</div>;

  return (
    <ul style={s.list}>
      {runs.data.slice(0, MAX_ROWS).map((run) => (
        <li key={run.id}>
          <Link href={resultsHref(repoId, run.id)} onClick={onChoose} style={s.row}>
            <span style={s.summary}>
              {[...(run.pr_number != null ? [`#${run.pr_number}`] : []), ...runSummaryParts(run, t)].join(" · ")}
            </span>
            {run.id === shownId && (
              <span style={s.shown}>
                <Icon.Check size={13} aria-hidden />
                {t("results.shown")}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
