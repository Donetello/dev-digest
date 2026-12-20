/* CaseEditor — a modal to create or edit one eval case: name, diff (edit / preview), files, PR meta and
   the Expected output JSON. The parent decides how a case runs (`onRun`). The kit's Modal has no name,
   no Escape and no focus handling: those are added by the editor's own hooks, as in DocumentPreview. */
"use client";

import React from "react";
import { useEvalCases } from "@/lib/hooks/eval";
import { EditorDialog } from "./EditorDialog";
import { isNotFound } from "./helpers";
import type { CaseEditorOwner } from "./types";

export type { CaseEditorOwner } from "./types";

export function CaseEditor({
  owner,
  caseId,
  onClose,
  onRun,
  runBusy,
}: {
  owner: CaseEditorOwner;
  caseId?: string;
  onClose: () => void;
  onRun: (caseId: string) => void;
  runBusy: boolean;
}) {
  const cases = useEvalCases(owner);
  const existing = caseId ? cases.data?.cases.find((c) => c.id === caseId) : undefined;
  const pending = !!caseId && !existing && (cases.isLoading || cases.isFetching);
  // a failed read is not a deleted case: only a not-found answer means "gone"
  const loadFailed = !!caseId && !existing && cases.isError && !isNotFound(cases.error);
  return (
    <EditorDialog
      // a different case (or "new", or the same case once loaded) starts from its own values
      key={caseId ? `${caseId}:${existing ? "loaded" : "pending"}` : "new"}
      owner={owner}
      existing={existing}
      caseId={caseId}
      pending={pending}
      loadFailed={loadFailed}
      onRetry={() => void cases.refetch()}
      onClose={onClose}
      onRun={onRun}
      runBusy={runBusy}
    />
  );
}
