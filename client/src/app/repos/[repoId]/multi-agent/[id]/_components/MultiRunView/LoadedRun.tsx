/* The loaded results of one multi-agent run. The view, the agent, the finding and the open trace
   live in the address; its values are only compared with the loaded run. */
"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { MultiAgentRun, PrMeta } from "@devdigest/shared";
import { useRefreshPrRuns } from "@/lib/hooks/reviews";
import { RunTraceDrawer } from "../../../../_components/RunTraceDrawer";
import { alsoFlaggedBy, resultsHref, toFindingRecord, type ResultsParams } from "../../helpers";
import { ColumnsView } from "../ColumnsView";
import { Disagreements } from "../Disagreements";
import { RunHeader, type ResultsView } from "../RunHeader";
import { TabsView } from "../TabsView";
import { useStatusChanges } from "./useStatusChanges";
import { s } from "./styles";

export function LoadedRun({
  repoId,
  run,
  pull,
  prNumber,
  repoFullName,
}: {
  repoId: string;
  run: MultiAgentRun;
  /** The run's PR in the PR list; undefined until the list has loaded. */
  pull: PrMeta | undefined;
  prNumber: number | null;
  repoFullName: string | null;
}) {
  const t = useTranslations("multiAgent");
  const tReview = useTranslations("prReview");
  const router = useRouter();
  const search = useSearchParams();
  const { refreshAfterRun } = useRefreshPrRuns(run.pr_id);
  const [announcement, setAnnouncement] = React.useState("");
  const [openRequest, setOpenRequest] = React.useState(0);
  const fallbackName = tReview("reviewRun.agentFallback");

  useStatusChanges(run.columns, (changed, before) => {
    // The PR page's runs and findings are stale once an agent has ended.
    if (changed.some((c) => before.get(c.run_id) === "running")) refreshAfterRun();
    setAnnouncement(
      changed
        .map((c) =>
          t("results.statusChanged", { agent: c.agent_name ?? fallbackName, status: t(`status.${c.status}`) }),
        )
        .join(". "),
    );
  });

  const view: ResultsView = search.get("view") === "tabs" ? "tabs" : "columns";
  const address: ResultsParams = {
    view,
    agent: search.get("agent"),
    finding: search.get("finding"),
    trace: search.get("trace"),
  };
  const setAddress = (patch: ResultsParams) =>
    router.replace(resultsHref(repoId, run.id, { ...address, ...patch }), { scroll: false });

  const openFinding = (agent: string, finding: string) => {
    setOpenRequest((n) => n + 1);
    setAddress({ view: "tabs", agent, finding });
  };
  // Only a run of the shown multi-agent run can be traced.
  const traced = run.columns.find((c) => c.run_id === address.trace);
  const alsoFlagged = alsoFlaggedBy(run, fallbackName);

  return (
    <>
      <RunHeader
        repoId={repoId}
        run={run}
        prNumber={prNumber}
        prTitle={pull?.title ?? null}
        headChanged={run.head_changed || (!!pull && pull.head_sha !== run.head_sha)}
        repoFullName={repoFullName}
        view={view}
        onViewChange={(next) => setAddress({ view: next })}
      />
      <span role="status" style={s.hidden}>
        {announcement}
      </span>
      {view === "tabs" ? (
        <TabsView
          run={run}
          alsoFlagged={alsoFlagged}
          agent={address.agent ?? null}
          finding={address.finding ?? null}
          openRequest={openRequest}
          onChooseAgent={(agent) => setAddress({ agent, finding: null })}
          onOpenTrace={(trace) => setAddress({ trace })}
        />
      ) : (
        <ColumnsView
          run={run}
          alsoFlagged={alsoFlagged}
          onOpenFinding={openFinding}
          onOpenTrace={(trace) => setAddress({ trace })}
        />
      )}
      <Disagreements run={run} onOpenFinding={openFinding} />
      {traced && (
        <RunTraceDrawer
          key={traced.run_id}
          runId={traced.run_id}
          agentName={traced.agent_name ?? fallbackName}
          prNumber={prNumber}
          findings={(traced.findings ?? []).map(toFindingRecord)}
          ranAt={run.ran_at}
          running={traced.status === "running"}
          onClose={() => setAddress({ trace: null })}
        />
      )}
    </>
  );
}
