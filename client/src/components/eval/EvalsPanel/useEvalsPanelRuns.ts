/* useEvalsPanelRuns — starting and cancelling runs for the Evals tab: the single-case run in flight,
   whether starting is blocked, the start error and its text. The panel only renders what this returns. */
"use client";

import React from "react";
import type { AgentListItem, EvalCase, EvalRun } from "@devdigest/shared";
import { useCancelEvalRun, useEvalRun, type StartEvalRunInput } from "@/lib/hooks/eval";
import { useStartEvalRunWithError } from "../useStartEvalRunWithError";
import { runningFullRun, singleCaseHost } from "./helpers";
import type { EvalsPanelOwner } from "./types";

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
  const { isPending, error: runError, errorText, start, clearError } = useStartEvalRunWithError(owner);
  const cancel = useCancelEvalRun();
  const [single, setSingle] = React.useState<{ runId: string; caseId: string } | null>(null);
  const singleRun = useEvalRun(single?.runId);

  const runningFull = runningFullRun(runList);
  const singleRunning = !!single && (singleRun.data ? singleRun.data.status === "running" : !singleRun.isError);
  const busy = !!runningFull || singleRunning || isPending;
  const skillWithoutAgent = owner.kind === "skill" && !agentsLoading && agentList.length === 0;
  const blockedRuns = busy || skillWithoutAgent;

  async function startRun(caseId: string, body: StartEvalRunInput) {
    const provider = agentList.find((a) => a.id === (body.host_agent_id ?? owner.id))?.provider ?? "";
    const run = await start(body, provider);
    if (run) setSingle({ runId: run.id, caseId });
  }

  async function runCase(caseId: string) {
    if (blockedRuns) return;
    const c = caseList.find((x) => x.id === caseId);
    clearError();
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

  return {
    runningFull,
    single,
    singleRunning,
    blockedRuns,
    skillWithoutAgent,
    runError,
    startErrorText: errorText,
    runCase,
    /** A single-case run started from the Run eval dialog. */
    trackSingle: (runId: string, caseId: string) => setSingle({ runId, caseId }),
    cancelRun: (runId: string) => cancel.mutate(runId),
  };
}
