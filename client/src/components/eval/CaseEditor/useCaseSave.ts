/* useCaseSave — saving a case: field checks, the create / update call, and mapping the server's error
   codes to the field they belong to (with focus moved there). */
import React from "react";
import { useTranslations } from "next-intl";
import { EVAL_LIMITS, type EvalExpectationInput } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useCreateEvalCase, useUpdateEvalCase } from "@/lib/hooks/eval";
import type { ParsedExpectedOutput } from "./helpers";
import type { CaseEditorOwner, CaseFormValues, Field, FieldErrors, Tab, View } from "./types";

export function useCaseSave({
  owner,
  caseId,
  values,
  parsed,
  unchanged,
  runOnSave,
  tab,
  view,
  showDiffEditor,
  onRun,
  onClose,
}: {
  owner: CaseEditorOwner;
  caseId: string | undefined;
  values: CaseFormValues;
  parsed: ParsedExpectedOutput;
  /** An existing case without edits: nothing to save. */
  unchanged: boolean;
  runOnSave: boolean;
  tab: Tab;
  view: View;
  /** Brings the diff textarea on screen (Diff tab, Edit view). */
  showDiffEditor: () => void;
  onRun: (caseId: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const te = (key: string, v?: Record<string, string | number>) => t(`caseEditor.errors.${key}`, v);
  const create = useCreateEvalCase();
  const update = useUpdateEvalCase();
  const nameRef = React.useRef<HTMLInputElement>(null);
  const diffRef = React.useRef<HTMLTextAreaElement>(null);
  const expectedRef = React.useRef<HTMLTextAreaElement>(null);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [focusField, setFocusField] = React.useState<Field | null>(null);

  const saving = create.isPending || update.isPending;
  const saveBlocked = saving || !parsed.ok || unchanged;

  // Move focus to the first field in error once its input is on screen.
  React.useEffect(() => {
    if (!focusField) return;
    const target = { name: nameRef, diff: diffRef, expected: expectedRef }[focusField].current;
    target?.focus();
    setFocusField(null);
  }, [focusField, tab, view]);

  function fail(next: FieldErrors, field: Field) {
    setErrors(next);
    if (field === "diff") showDiffEditor();
    setFocusField(field);
  }

  function serverError(e: unknown) {
    const err = e instanceof ApiError ? e : null;
    const index = (err?.details as { index?: number } | undefined)?.index;
    if (err?.status === 413) return fail({ diff: te("diffTooLarge") }, "diff");
    if (err?.code === "name_taken") return fail({ name: te("nameTaken") }, "name");
    if (err?.code === "invalid_diff") return fail({ diff: te("invalidDiff") }, "diff");
    if (err?.code === "expectation_out_of_diff") {
      return fail({ expected: index != null ? te("outOfDiff", { index: index + 1 }) : te("outOfDiffUnknown") }, "expected");
    }
    if (err?.code === "conflicting_expectations") {
      return fail(
        { expected: index != null ? te("conflicting", { index: index + 1 }) : te("conflictingUnknown") },
        "expected",
      );
    }
    setErrors({ general: te("saveFailed", { message: e instanceof Error ? e.message : "" }) });
  }

  async function save() {
    if (saveBlocked || !parsed.ok) return;
    const trimmed = values.name.trim();
    if (trimmed.length === 0) return fail({ name: te("nameEmpty") }, "name");
    if (trimmed.length > EVAL_LIMITS.nameMax) return fail({ name: te("nameTooLong") }, "name");
    if (values.diff.trim().length === 0) return fail({ diff: te("diffEmpty") }, "diff");
    setErrors({});
    const body = {
      name: trimmed,
      input_diff: values.diff,
      pr_meta: { title: values.prTitle, description: values.prBody === "" ? null : values.prBody },
      expectations: parsed.items as EvalExpectationInput[],
    };
    try {
      const saved = caseId
        ? await update.mutateAsync({ id: caseId, body })
        : await create.mutateAsync({ owner_kind: owner.kind, owner_id: owner.id, ...body });
      if (runOnSave) onRun(saved.id);
      onClose();
    } catch (e) {
      serverError(e);
    }
  }

  function clearError(field: Field) {
    setErrors((p) => (p[field] ? { ...p, [field]: undefined } : p));
  }

  return { errors, clearError, save, saving, saveBlocked, refs: { name: nameRef, diff: diffRef, expected: expectedRef } };
}
