/* EvalsPanel — the Evals tab of an agent or a skill: metric cards of the latest done full run, the
   running / cancelled / failed lines, and the owner's cases with Run, Edit and Delete. Used by two
   routes (agents, skills), so it lives here. Dialogs it opens (Case Editor, Run eval, the two
   confirmations) are named, trap Tab, close on Escape and give the focus back to what opened them. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import { useAgents } from "@/lib/hooks/agents";
import { useDeleteEvalCase, useEvalCases, useEvalRuns } from "@/lib/hooks/eval";
import { CaseEditor } from "../CaseEditor/CaseEditor";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { latestDoneFull, previousDoneFull } from "../helpers";
import { RunEvalDialog } from "../RunEvalDialog/RunEvalDialog";
import { CasesSection } from "./_components/CasesSection/CasesSection";
import { MetricsSection } from "./_components/MetricsSection/MetricsSection";
import { latestFullRun } from "./helpers";
import type { EvalsPanelOwner, PanelDialog } from "./types";
import { useEvalsPanelRuns } from "./useEvalsPanelRuns";

export type { EvalsPanelOwner } from "./types";

export function EvalsPanel({ owner, headerAction }: { owner: EvalsPanelOwner; headerAction?: React.ReactNode }) {
  const t = useTranslations("eval");
  const cases = useEvalCases(owner);
  const runs = useEvalRuns(owner);
  const agents = useAgents();
  const remove = useDeleteEvalCase();
  // The Case Editor stays open under a Run eval dialog started from it, so it has its own state.
  const [editor, setEditor] = React.useState<{ caseId?: string } | null>(null);
  const [dialog, setDialog] = React.useState<PanelDialog | null>(null);

  const caseList = cases.data?.cases ?? [];
  const runList = runs.data ?? [];
  const agentList = agents.data ?? [];
  const run = useEvalsPanelRuns({
    owner,
    caseList,
    runList,
    agentList,
    agentsLoading: agents.isLoading,
    onNeedHost: (caseId, caseName) => setDialog({ kind: "run", variant: "single_case", caseId, caseName }),
  });

  if (cases.isLoading || runs.isLoading) {
    return (
      <div role="status" aria-label={t("evalsTab.loading")} style={{ display: "grid", gap: 12 }}>
        <Skeleton height={76} />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} height={40} />
        ))}
      </div>
    );
  }
  if (cases.isError || runs.isError) {
    return (
      <ErrorState
        title={t("evalsTab.loadError")}
        onRetry={() => {
          void cases.refetch();
          void runs.refetch();
        }}
      />
    );
  }

  const editorOwner = { kind: owner.kind, id: owner.id, name: owner.name };
  const singleCaseId = run.singleRunning ? (run.single?.caseId ?? null) : null;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <MetricsSection
        owner={owner}
        headerAction={headerAction}
        hasCases={caseList.length > 0}
        runs={{
          runningFull: run.runningFull,
          lastFull: latestFullRun(runList),
          latest: latestDoneFull(runList),
          previous: previousDoneFull(runList),
        }}
        agentList={agentList}
        actions={{
          onNewCase: () => setEditor({}),
          onCancelRun: (runId) => setDialog({ kind: "cancel", runId }),
        }}
      />

      {caseList.length > 0 && (
        <CasesSection
          cases={caseList}
          blockedRuns={run.blockedRuns}
          notes={{
            skillWithoutAgent: run.skillWithoutAgent,
            startErrorText: run.startErrorText,
            showAddKey: run.runError?.code === "llm_key_missing",
          }}
          singleCaseId={singleCaseId}
          actions={{
            onRunAll: () => setDialog({ kind: "run", variant: "full" }),
            onNewCase: () => setEditor({}),
            onRunCase: (id) => void run.runCase(id),
            onEditCase: (id) => setEditor({ caseId: id }),
            onDeleteCase: (c) => setDialog({ kind: "delete", target: c }),
          }}
        />
      )}

      {editor && (
        <CaseEditor
          owner={editorOwner}
          caseId={editor.caseId}
          onClose={() => setEditor(null)}
          onRun={(id) => void run.runCase(id)}
          runBusy={singleCaseId !== null && singleCaseId === editor.caseId}
        />
      )}
      {dialog?.kind === "run" && (
        <RunEvalDialog
          owner={editorOwner}
          variant={dialog.variant}
          caseId={dialog.caseId}
          caseName={dialog.caseName}
          onStarted={(started) => {
            if (dialog.variant === "single_case" && dialog.caseId) run.trackSingle(started.id, dialog.caseId);
          }}
          onClose={() => setDialog((d) => (d?.kind === "run" ? null : d))}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          danger
          title={t("evalsTab.deleteConfirm.title", { name: dialog.target.name })}
          body={t("evalsTab.deleteConfirm.body")}
          cancelLabel={t("evalsTab.deleteConfirm.cancel")}
          confirmLabel={t("evalsTab.deleteConfirm.confirm")}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            remove.mutate({ id: dialog.target.id, owner: { kind: owner.kind, id: owner.id } });
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === "cancel" && (
        <ConfirmDialog
          danger
          title={t("evalsTab.cancelConfirm.title")}
          body={t("evalsTab.cancelConfirm.body")}
          cancelLabel={t("evalsTab.cancelConfirm.keep")}
          confirmLabel={t("evalsTab.cancelConfirm.confirm")}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            run.cancelRun(dialog.runId);
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
