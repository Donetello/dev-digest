/* useFromFindingSave — saving the expectation (as a new case, or added to an existing one) and mapping
   the server's error codes to the field they belong to, with focus moved there. */
import React from "react";
import { useTranslations } from "next-intl";
import { EVAL_LIMITS, type EvalCaseDraft } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useAddEvalExpectation, useCreateEvalCase } from "@/lib/hooks/eval";
import { useToast } from "@/lib/toast";
import type { Field, FormErrors } from "./constants";
import type { FromFindingForm } from "./useFromFindingForm";

export function useFromFindingSave({
  draft,
  form,
  ready,
  onClose,
}: {
  draft: EvalCaseDraft | undefined;
  form: FromFindingForm;
  /** The draft is loaded: saving is possible. */
  ready: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("eval");
  const toast = useToast();
  const create = useCreateEvalCase();
  const addExpectation = useAddEvalExpectation();
  const nameRef = React.useRef<HTMLInputElement>(null);
  const startRef = React.useRef<HTMLInputElement>(null);
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [focusField, setFocusField] = React.useState<Field | null>(null);
  const saving = create.isPending || addExpectation.isPending;
  const saveBlocked = !ready || saving;

  // Move focus to the field in error once it is on screen.
  React.useEffect(() => {
    if (!focusField) return;
    (focusField === "name" ? nameRef : startRef).current?.focus();
    setFocusField(null);
  }, [focusField]);

  function fail(next: FormErrors, field?: Field) {
    setErrors(next);
    if (field) setFocusField(field);
  }

  function clearError(field: Field) {
    setErrors((p) => (p[field] ? { ...p, [field]: undefined } : p));
  }

  async function save() {
    const { expectation, useExisting, linesValid, name } = form;
    if (saveBlocked || !draft || !expectation) return;
    if (!linesValid) return fail({ lines: t("fromFinding.errors.lines") }, "lines");
    setErrors({});
    try {
      let savedName: string;
      if (useExisting) {
        const saved = await addExpectation.mutateAsync({ caseId: useExisting.id, expectation });
        savedName = saved.name;
      } else {
        const trimmed = name.trim();
        if (trimmed.length === 0) return fail({ name: t("fromFinding.errors.nameEmpty") }, "name");
        if (trimmed.length > EVAL_LIMITS.nameMax) return fail({ name: t("fromFinding.errors.nameTooLong") }, "name");
        const saved = await create.mutateAsync({
          owner_kind: "agent",
          owner_id: draft.agent.id,
          name: trimmed,
          input_diff: draft.input_diff,
          pr_meta: { title: draft.pr_title, description: draft.pr_description },
          expectations: [expectation],
          source_finding_id: draft.finding_id,
        });
        savedName = saved.name;
      }
      toast.success(t("fromFinding.saved", { name: savedName }), {
        label: t("fromFinding.openCase"),
        href: `/agents/${draft.agent.id}?tab=evals`,
      });
      onClose();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : undefined;
      if (code === "name_taken") fail({ name: t("fromFinding.errors.nameTaken") }, "name");
      else if (code === "expectation_out_of_diff") fail({ lines: t("fromFinding.errors.outOfDiff") }, "lines");
      else if (code === "conflicting_expectations") fail({ lines: t("fromFinding.errors.conflicting") }, "lines");
      else if (code === "duplicate_expectation") fail({ lines: t("fromFinding.errors.duplicate") }, "lines");
      else fail({ general: t("fromFinding.errors.saveFailed", { message: e instanceof Error ? e.message : "" }) });
    }
  }

  return { errors, clearError, save, saving, saveBlocked, nameRef, startRef };
}
