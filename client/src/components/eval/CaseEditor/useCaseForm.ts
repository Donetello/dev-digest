/* useCaseForm — the editor's form values. They start from the case as it was when the editor opened
   (a different case remounts the editor); `dirty` tells whether anything was edited since. */
import React from "react";
import type { EvalCase } from "@devdigest/shared";
import { expectationsText } from "./helpers";
import type { CaseFormValues } from "./types";

export function useCaseForm(existing: EvalCase | undefined) {
  const [initial] = React.useState<CaseFormValues>(() => ({
    name: existing?.name ?? "",
    diff: existing?.input_diff ?? "",
    prTitle: existing?.pr_meta.title ?? "",
    prBody: existing?.pr_meta.description ?? "",
    expected: existing ? expectationsText(existing.expectations) : "[]",
  }));
  const [values, setValues] = React.useState<CaseFormValues>(initial);
  const set = React.useCallback(
    <K extends keyof CaseFormValues>(key: K, next: CaseFormValues[K]) => setValues((v) => ({ ...v, [key]: next })),
    [],
  );
  const dirty = (Object.keys(initial) as (keyof CaseFormValues)[]).some((k) => values[k] !== initial[k]);
  return { values, set, dirty };
}
