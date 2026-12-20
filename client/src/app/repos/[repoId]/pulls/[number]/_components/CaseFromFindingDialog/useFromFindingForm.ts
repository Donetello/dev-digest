/* useFromFindingForm — the user's edits on top of the server's draft; until a field is touched the
   draft's own value shows. Also the expectation to save and the case it is added to. */
import React from "react";
import type { EvalCaseDraft, EvalExpectationInput, EvalExpectationKind } from "@devdigest/shared";
import type { Target } from "./constants";
import { kebabName } from "./helpers";

export function useFromFindingForm(draft: EvalCaseDraft | undefined) {
  const [target, setTarget] = React.useState<Target>("new");
  const [nameEdit, setName] = React.useState<string | null>(null);
  const [kindEdit, setKind] = React.useState<EvalExpectationKind | null>(null);
  const [startEdit, setStart] = React.useState<string | null>(null);
  const [endEdit, setEnd] = React.useState<string | null>(null);
  const [existingEdit, setExisting] = React.useState<string | null>(null);

  const name = nameEdit ?? (draft ? kebabName(draft.expectation.title ?? "") : "");
  const kind = kindEdit ?? draft?.expectation.kind ?? "must_find";
  const startText = startEdit ?? String(draft?.expectation.start_line ?? "");
  const endText = endEdit ?? String(draft?.expectation.end_line ?? "");
  const start = Number(startText);
  const end = Number(endText);
  const linesValid = Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start;
  const existingCases = draft?.existing_cases ?? [];
  const existing = existingCases.find((c) => c.id === (existingEdit ?? existingCases[0]?.id));
  // The case the expectation is added to; undefined = a new case.
  const useExisting = target === "existing" ? existing : undefined;

  const expectation: EvalExpectationInput | null = draft
    ? {
        ...draft.expectation,
        kind,
        start_line: linesValid ? start : draft.expectation.start_line,
        end_line: linesValid ? end : draft.expectation.end_line,
        source_finding_id: draft.finding_id,
      }
    : null;

  return {
    target,
    setTarget,
    name,
    setName,
    kind,
    setKind,
    startText,
    setStart,
    endText,
    setEnd,
    linesValid,
    existingCases,
    existing,
    setExisting,
    useExisting,
    expectation,
  };
}

export type FromFindingForm = ReturnType<typeof useFromFindingForm>;
