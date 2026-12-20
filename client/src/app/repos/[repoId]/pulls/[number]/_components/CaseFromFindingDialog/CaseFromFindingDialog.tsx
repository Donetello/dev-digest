/* CaseFromFindingDialog — turns a decided finding into an eval case: a new case, or one more
   expectation of an existing case of the same agent. The server builds the draft; the user may change
   the name, the kind and the lines. Cancel, Escape and close store nothing. The kit's Modal has no
   name, no Escape and no focus handling: those are added by useDialogA11y, as in DocumentPreview. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { ApiError } from "@/lib/api";
import { useEvalCaseDraft } from "@/lib/hooks/eval";
import { githubPrUrl } from "@/lib/github-urls";
import { useDialogA11y } from "@/components/eval/useDialogA11y";
import { DiffPreview } from "@/components/eval/DiffPreview/DiffPreview";
import { errorStyle } from "./constants";
import { DraftStatus } from "./DraftStatus";
import { ExpectationFieldset } from "./ExpectationFieldset";
import { TargetFieldset } from "./TargetFieldset";
import { draftState } from "./helpers";
import { useFromFindingForm } from "./useFromFindingForm";
import { useFromFindingSave } from "./useFromFindingSave";

export function CaseFromFindingDialog({ findingId, onClose }: { findingId: string; onClose: () => void }) {
  const t = useTranslations("eval");
  const draftQuery = useEvalCaseDraft(findingId);
  const draft = draftQuery.data;
  const titleId = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  useDialogA11y(root, titleId, onClose, "button");
  const form = useFromFindingForm(draft);
  const state = draftState({
    isLoading: draftQuery.isLoading,
    isError: draftQuery.isError,
    errorCode: draftQuery.error instanceof ApiError ? draftQuery.error.code : undefined,
  });
  const { errors, clearError, save, saving, saveBlocked, nameRef, startRef } = useFromFindingSave({
    draft,
    form,
    ready: state === "ready",
    onClose,
  });
  const { expectation, useExisting } = form;

  const previewDiff = useExisting ? useExisting.input_diff : (draft?.input_diff ?? "");
  const previewExpectations = expectation ? [expectation, ...(useExisting ? useExisting.expectations : [])] : [];

  return (
    <div ref={root}>
      <Modal
        width={760}
        title={
          <span id={titleId}>
            {draft ? t("fromFinding.title", { agent: draft.agent.name }) : t("fromFinding.titleLoading")}
          </span>
        }
        onClose={onClose}
        footer={
          <div style={{ display: "grid", gap: 10 }}>
            {errors.general && (
              <div role="alert" style={{ ...errorStyle, marginTop: 0 }}>
                {errors.general}
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <Button kind="secondary" onClick={onClose}>
                {t("fromFinding.cancel")}
              </Button>
              <Button
                kind="primary"
                aria-disabled={saveBlocked}
                style={saveBlocked ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
                onClick={() => void save()}
              >
                {saving ? t("fromFinding.saving") : t("fromFinding.save")}
              </Button>
            </div>
          </div>
        }
      >
        <div style={{ padding: "16px 24px", display: "grid", gap: 16, color: "var(--text-primary)", fontSize: 14 }}>
          {state !== "ready" && (
            <DraftStatus
              state={state}
              error={draftQuery.error instanceof Error ? draftQuery.error : null}
              onRetry={() => void draftQuery.refetch()}
            />
          )}
          {state === "ready" && draft && expectation && (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
                <span>{t("fromFinding.source", { repo: draft.repo, pr: draft.pr_number, title: draft.expectation.title ?? "" })}</span>
                <a
                  href={githubPrUrl(draft.repo, draft.pr_number)}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "var(--accent-text)", textDecoration: "underline" }}
                >
                  {t("fromFinding.sourceLink")}
                </a>
              </div>
              <TargetFieldset
                titleId={titleId}
                form={form}
                nameError={errors.name}
                nameRef={nameRef}
                onNameChange={(v) => {
                  form.setName(v);
                  clearError("name");
                }}
              />
              <ExpectationFieldset
                titleId={titleId}
                form={form}
                expectation={expectation}
                linesError={errors.lines}
                startRef={startRef}
                onLinesChange={() => clearError("lines")}
              />
              <DiffPreview diff={previewDiff} expectations={previewExpectations} />
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
