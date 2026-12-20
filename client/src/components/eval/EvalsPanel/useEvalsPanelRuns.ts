/* useEvalsPanelRuns — starting and cancelling runs for the Evals tab: the single-case run in flight,
   whether starting is blocked, the start error and its text. The panel only renders what this returns. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { AgentListItem, EvalCase, EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCancelEvalRun, useEvalRun, useStartEvalRun } from "@/lib/hooks/eval";
import { hasOwnStartErrorText } from "../helpers";
import { runningFullRun, singleCaseHost } from "./helpers";
import type { EvalsPanelOwner } from "./types";

type StartBody = Parameters<ReturnType<typeof useStartEvalRun>["mutateAsync"]>[0];

export function useEvalsPanelRuns({
  owner,
  caseList,
  runList,
  agentList,
  agentsLoading,
  onNeedHost,
}: {
  owner: EvalsPanelOwner;
  caseList: readonly EvalCase[];
  runList: readonly EvalRun[];
  agentList: readonly AgentListItem[];
  agentsLoading: boolean;
  /** A skill case with no known host agent: the panel asks for one (the Run eval dialog). */
  onNeedHost: (caseId: string, caseName: string) => void;
}) {
  const t = useTranslations("eval");
  const start = useStartEvalRun(owner);
  const cancel = useCancelEvalRun();
  const [single, setSingle] = React.useState<{ runId: string; caseId: string } | null>(null);
  const [runError, setRunError] = React.useState<{ code: string; message: string; provider: string } | null>(null);
  const singleRun = useEvalRun(single?.runId);

  const runningFull = runningFullRun(runList);
  const singleRunning = !!single && (singleRun.data ? singleRun.data.status === "running" : !singleRun.isError);
  const busy = !!runningFull || singleRunning || start.isPending;
  const skillWithoutAgent = owner.kind === "skill" && !agentsLoading && agentList.length === 0;
  const blockedRuns = busy || skillWithoutAgent;

  async function startRun(caseId: string, body: StartBody) {
    try {
      const run = await start.mutateAsync(body);
      setSingle({ runId: run.id, caseId });
    } catch (e) {
      setRunError({
        code: e instanceof ApiError ? (e.code ?? "other") : "other",
        message: e instanceof Error ? e.message : "",
        provider: agentList.find((a) => a.id === (body.host_agent_id ?? owner.id))?.provider ?? "",
      });
    }
  }

  async function runCase(caseId: string) {
    if (blockedRuns) return;
    const c = caseList.find((x) => x.id === caseId);
    setRunError(null);
    if (owner.kind === "skill") {
      const host = singleCaseHost(runList, agentList.map((a) => a.id));
      if (!host) {
        onNeedHost(caseId, c?.name ?? "");
        return;
      }
      await startRun(caseId, { trials: 1, case_id: caseId, host_agent_id: host });
    } else {
      await startRun(caseId, { case_id: caseId });
    }
  }

  const startErrorText = runError
    ? hasOwnStartErrorText(runError.code)
      ? t(`runDialog.errors.${runError.code}`, { max: 50, provider: runError.provider })
      : t("runDialog.errors.other", { message: runError.message })
    : null;

  return {
    runningFull,
    single,
    singleRunning,
    blockedRuns,
    skillWithoutAgent,
    runError,
    startErrorText,
    runCase,
    /** A single-case run started from the Run eval dialog. */
    trackSingle: (runId: string, caseId: string) => setSingle({ runId, caseId }),
    cancelRun: (runId: string) => cancel.mutate(runId),
  };
}
