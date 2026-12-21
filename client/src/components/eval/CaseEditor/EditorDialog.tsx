/* EditorDialog — the form of one case inside the kit's Modal. Form values, save and dialog behaviour
   live in hooks; the fields are sub-components. The parent (CaseEditor) supplies the loaded case. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal, Skeleton } from "@devdigest/ui";
import type { EvalCase } from "@devdigest/shared";
import { DiscardDialog } from "./DiscardDialog";
import { EditorFooter } from "./EditorFooter";
import { ExpectedField } from "./ExpectedField";
import { InputSection } from "./InputSection";
import { NameField } from "./NameField";
import { appendSkeleton, issueMessage, lastRunText, parseExpectedOutput, sourceText } from "./helpers";
import type { CaseEditorOwner, Tab, View } from "./types";
import { useCaseForm } from "./useCaseForm";
import { useCaseSave } from "./useCaseSave";
import { useEditorA11y } from "./useEditorA11y";

export function EditorDialog({
  owner,
  existing,
  caseId,
  pending,
  loadFailed,
  onRetry,
  onClose,
  onRun,
  runBusy,
}: {
  owner: CaseEditorOwner;
  existing: EvalCase | undefined;
  caseId: string | undefined;
  pending: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  onClose: () => void;
  onRun: (caseId: string) => void;
  runBusy: boolean;
}) {
  const t = useTranslations("eval");
  const titleId = React.useId();
  const hintId = React.useId();
  const { values, set, dirty } = useCaseForm(existing);
  const [tab, setTab] = React.useState<Tab>("diff");
  const [view, setView] = React.useState<View>("edit");
  const [runOnSave, setRunOnSave] = React.useState(false);
  const [confirmDiscard, setConfirmDiscard] = React.useState(false);

  const parsed = React.useMemo(() => parseExpectedOutput(values.expected), [values.expected]);
  const { errors, clearError, save, saving, saveBlocked, refs } = useCaseSave({
    owner,
    caseId,
    values,
    parsed,
    unchanged: !!existing && !dirty,
    runOnSave,
    tab,
    view,
    showDiffEditor: () => {
      setTab("diff");
      setView("edit");
    },
    onRun,
    onClose,
  });
  const { root, requestClose } = useEditorA11y({
    titleId,
    initialFocus: refs.name,
    dirty,
    confirming: confirmDiscard,
    onClose,
    askDiscard: () => setConfirmDiscard(true),
  });

  const expectedError = !parsed.ok ? issueMessage(t, parsed.issue) : errors.expected;
  const runBlocked = dirty || !caseId || runBusy;
  const showHint = dirty || !caseId;

  return (
    <div ref={root}>
      <Modal
        width={780}
        title={
          <span id={titleId}>
            {existing ? t("caseEditor.title", { name: existing.name }) : t("caseEditor.newTitle")}
          </span>
        }
        subtitle={t("caseEditor.subtitle", { owner: owner.name })}
        onClose={requestClose}
        footer={
          <EditorFooter
            hintId={hintId}
            generalError={errors.general}
            showHint={showHint}
            runOnSave={{ checked: runOnSave, onChange: setRunOnSave }}
            run={{
              blocked: runBlocked,
              busy: runBusy,
              onRun: () => {
                if (!runBlocked && caseId) onRun(caseId);
              },
            }}
            save={{ blocked: saveBlocked, saving, onSave: () => void save() }}
            onCancel={requestClose}
          />
        }
      >
        {pending ? (
          <div role="status" aria-label={t("caseEditor.loading")} style={{ padding: 24, display: "grid", gap: 12 }}>
            <Skeleton height={36} />
            <Skeleton height={160} />
            <Skeleton height={100} />
          </div>
        ) : loadFailed ? (
          <div role="alert" style={{ padding: 24, display: "grid", gap: 12, justifyItems: "start" }}>
            <p style={{ color: "var(--text-primary)", margin: 0 }}>{t("caseEditor.loadError")}</p>
            <Button kind="secondary" size="sm" onClick={onRetry}>
              {t("caseEditor.retry")}
            </Button>
          </div>
        ) : caseId && !existing ? (
          <p style={{ padding: 24, color: "var(--text-primary)" }}>{t("caseEditor.gone")}</p>
        ) : (
          <div style={{ padding: "16px 24px", display: "grid", gap: 18 }}>
            <NameField
              titleId={titleId}
              value={values.name}
              error={errors.name}
              inputRef={refs.name}
              onChange={(v) => {
                set("name", v);
                clearError("name");
              }}
            />
            <InputSection
              titleId={titleId}
              values={values}
              parsed={parsed}
              diffError={errors.diff}
              diffRef={refs.diff}
              nav={{ tab, view, onTab: setTab, onView: setView }}
              onChange={(key, v) => {
                set(key, v);
                if (key === "diff") clearError("diff");
              }}
            />
            <ExpectedField
              titleId={titleId}
              value={values.expected}
              valid={parsed.ok}
              error={expectedError}
              inputRef={refs.expected}
              onChange={(v) => {
                set("expected", v);
                clearError("expected");
              }}
              onAddSkeleton={() => set("expected", appendSkeleton(values.expected))}
            />
            <div style={{ display: "grid", gap: 4, fontSize: 13, color: "var(--text-primary)" }}>
              <div>{lastRunText(t, existing?.last_result)}</div>
              <div style={{ color: "var(--text-secondary)" }}>{sourceText(t, existing?.source)}</div>
            </div>
          </div>
        )}
      </Modal>
      {confirmDiscard && (
        <DiscardDialog
          onKeep={() => setConfirmDiscard(false)}
          onDiscard={() => {
            setConfirmDiscard(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}
