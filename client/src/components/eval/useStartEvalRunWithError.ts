/* useStartEvalRunWithError — starts an eval run and keeps a start failure for showing in place: the
   error code and message, and the text for them. Shared by the Run eval dialog and the Evals panel, so
   the classification of the failure lives once. The mutation is marked INLINE_ERROR_META, so a failure
   shown here never also raises the global toast. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EVAL_LIMITS, type EvalRun } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import { useStartEvalRun, type EvalOwnerRef, type StartEvalRunInput } from "@/lib/hooks/eval";
import { hasOwnStartErrorText } from "./helpers";

export interface StartError {
  code: string;
  message: string;
  provider: string;
}

export function useStartEvalRunWithError(owner: EvalOwnerRef) {
  const t = useTranslations("eval");
  const mutation = useStartEvalRun(owner);
  const [error, setError] = React.useState<StartError | null>(null);

  /** The started run, or null when starting failed (the failure is in `error` / `errorText`). */
  async function start(body: StartEvalRunInput, provider: string): Promise<EvalRun | null> {
    setError(null);
    try {
      return await mutation.mutateAsync(body);
    } catch (e) {
      setError({
        code: e instanceof ApiError ? (e.code ?? "other") : "other",
        message: e instanceof Error ? e.message : "",
        provider,
      });
      return null;
    }
  }

  const errorText = error
    ? hasOwnStartErrorText(error.code)
      ? t(`runDialog.errors.${error.code}`, { max: EVAL_LIMITS.maxCasesPerRun, provider: error.provider })
      : t("runDialog.errors.other", { message: error.message })
    : null;

  return { isPending: mutation.isPending, error, errorText, start, clearError: () => setError(null) };
}
