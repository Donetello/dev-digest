/* RunStatusCell — the Pass column of a run row that has no result to show: "Running 3/8", "failed" (the error as
   its tooltip) or "cancelled". A done run shows its pass count instead. Used by /eval and /eval/[agentId]. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { EvalRun } from "@devdigest/shared";

export function RunStatusCell({ run }: { run: EvalRun }) {
  const t = useTranslations("eval");
  if (run.status === "running") {
    return (
      <span className="tnum">
        {t("runStatus.running", { done: run.case_trials_completed, total: run.case_trials_total })}
      </span>
    );
  }
  if (run.status === "failed") {
    return (
      <span title={run.error ?? undefined} style={{ fontWeight: 600 }}>
        ✕ {t("runStatus.failed")}
      </span>
    );
  }
  if (run.status === "cancelled") return <span>⊘ {t("runStatus.cancelled")}</span>;
  return (
    <span className="tnum">
      {run.cases_passed}/{run.cases_total}
    </span>
  );
}
