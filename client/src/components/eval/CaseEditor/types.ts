/* CaseEditor/types — the editor's own types. */
export type Tab = "diff" | "files" | "prMeta";
export type View = "edit" | "preview";
export type Field = "name" | "diff" | "expected";

export interface FieldErrors {
  name?: string;
  diff?: string;
  expected?: string;
  general?: string;
}

export interface CaseEditorOwner {
  kind: "agent" | "skill";
  id: string;
  name: string;
}

/** The text of the form's fields. */
export interface CaseFormValues {
  name: string;
  diff: string;
  prTitle: string;
  prBody: string;
  expected: string;
}
