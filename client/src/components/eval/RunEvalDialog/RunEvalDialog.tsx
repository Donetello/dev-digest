/* RunEvalDialog — starts an eval run: trials per case, how many review calls it makes and what it may
   cost (AC-93, AC-94). For a skill it asks for the host agent; the single-case variant (AC-96) asks for
   the host only, with no trials. Start errors show as text above the buttons, never as a toast. The kit's
   Modal has no name, no Escape and no focus handling: useRunEvalDialogA11y adds them. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal, Skeleton } from "@devdigest/ui";
import { EVAL_LIMITS, type EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useAgents } from "@/lib/hooks/agents";
import { useEvalCases, useEvalRuns, useStartEvalRun } from "@/lib/hooks/eval";
import { estimateCost, formatUsd, hasOwnStartErrorText, latestDoneFull } from "../helpers";
import { HostSelect } from "./_components/HostSelect/HostSelect";
import { StartErrorAlert } from "./_components/StartErrorAlert/StartErrorAlert";
import { TrialsPicker } from "./_components/TrialsPicker/TrialsPicker";
import { latestHostId, resolveHostId } from "./helpers";
import { useRunEvalDialogA11y } from "./useRunEvalDialogA11y";

export interface RunEvalOwner {
  kind: "agent" | "skill";
  id: string;
  name: string;
}

export function RunEvalDialog({
  owner,
  variant,
  caseId,
  caseName,
  onStarted,
  onClose,
}: {
  owner: RunEvalOwner;
  variant: "full" | "single_case";
  caseId?: string;
  caseName?: string;
  onStarted: (run: EvalRun) => void;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const single = variant === "single_case";
  const cases = useEvalCases(owner);
  const agents = useAgents();
  const runs = useEvalRuns(owner);
  const start = useStartEvalRun(owner);
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useRunEvalDialogA11y(root, titleId, onClose);

  const agentList = agents.data ?? [];
  const [pickedHost, setPickedHost] = React.useState<string | null>(null);
  const [trials, setTrials] = React.useState<number>(EVAL_LIMITS.minTrials);
  const [error, setError] = React.useState<{ code: string; message: string } | null>(null);

  // The agent whose model runs the review: the owner itself, or the chosen host of a skill.
  const hostId = resolveHostId({
    ownerKind: owner.kind,
    ownerId: owner.id,
    agents: agentList,
    picked: pickedHost,
    latest: latestHostId(runs.data),
  });
  const agent = agentList.find((a) => a.id === hostId);
  const noAgent = owner.kind === "skill" && !agents.isLoading && agentList.length === 0;

  const caseCount = single ? 1 : (cases.data?.cases.length ?? 0);
  const effectiveTrials = single ? 1 : trials;
  const calls = caseCount * effectiveTrials;
  const estimate = estimateCost({
    lastDone: latestDoneFull(runs.data),
    agentModel: agent?.model,
    cases: caseCount,
    trials: effectiveTrials,
  });
  const ready = !!agent && !agents.isLoading && !cases.isLoading;
  const blocked = start.isPending || !ready || noAgent;

  async function run() {
    if (blocked) return;
    setError(null);
    try {
      const host = owner.kind === "skill" && hostId ? { host_agent_id: hostId } : {};
      const body = single ? { trials: 1, case_id: caseId, ...host } : { trials, ...host };
      const started = await start.mutateAsync(body);
      onStarted(started);
      onClose();
    } catch (e) {
      setError({
        code: e instanceof ApiError ? (e.code ?? "other") : "other",
        message: e instanceof Error ? e.message : "",
      });
    }
  }

  const errorText = error
    ? hasOwnStartErrorText(error.code)
      ? t(`runDialog.errors.${error.code}`, { max: EVAL_LIMITS.maxCasesPerRun, provider: agent?.provider ?? "" })
      : t("runDialog.errors.other", { message: error.message })
    : null;

  const dataset = cases.data?.dataset_version ?? 0;
  const summary = single
    ? t("runDialog.singleSummary", { dataset })
    : agent
      ? owner.kind === "skill"
        ? t("runDialog.summaryHost", {
            cases: caseCount,
            dataset,
            host: agent.name,
            version: agent.version,
            model: agent.model,
          })
        : t("runDialog.summary", { cases: caseCount, dataset, version: agent.version, model: agent.model })
      : null;

  const callsText = t(agent?.strategy === "map-reduce" ? "runDialog.callsAtLeast" : "runDialog.calls", {
    count: calls,
    provider: agent?.provider ?? "",
  });
  const estimateText =
    estimate.kind === "value"
      ? t("runDialog.estimate", { cost: formatUsd(estimate.usd) })
      : estimate.kind === "none"
        ? t("runDialog.estimateNone")
        : t("runDialog.estimateModelChanged");

  return (
    <div ref={root}>
      <Modal
        width={520}
        title={
          <span id={titleId}>
            {single
              ? t("runDialog.singleTitle", { name: caseName ?? "" })
              : t("runDialog.title", { name: owner.name })}
          </span>
        }
        onClose={onClose}
        footer={
          <div style={{ display: "grid", gap: 12 }}>
            {errorText && <StartErrorAlert text={errorText} missingKey={error?.code === "llm_key_missing"} />}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button kind="secondary" onClick={onClose}>
                {t("runDialog.cancel")}
              </Button>
              <Button
                kind="primary"
                aria-disabled={blocked}
                style={blocked ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                onClick={() => void run()}
              >
                {start.isPending
                  ? t("runDialog.starting")
                  : single
                    ? t("runDialog.runCase")
                    : t("runDialog.run", { count: caseCount })}
              </Button>
            </div>
          </div>
        }
      >
        <div style={{ padding: "16px 24px", display: "grid", gap: 14, color: "var(--text-primary)", fontSize: 14 }}>
          {noAgent ? (
            <div role="status">{t("runDialog.noAgent")}</div>
          ) : agents.isLoading || cases.isLoading ? (
            <div role="status" aria-label={t("runDialog.loadingAgent")}>
              <Skeleton height={16} width="70%" />
            </div>
          ) : (
            summary && <div style={{ color: "var(--text-secondary)" }}>{summary}</div>
          )}

          {owner.kind === "skill" && !noAgent && agentList.length > 0 && (
            <HostSelect id={`${titleId}-host`} value={hostId ?? ""} agents={agentList} onChange={setPickedHost} />
          )}

          {!single && <TrialsPicker name={`${titleId}-trials`} value={trials} onChange={setTrials} />}

          {ready && !noAgent && (
            <>
              <div>{callsText}</div>
              <div>{estimateText}</div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
