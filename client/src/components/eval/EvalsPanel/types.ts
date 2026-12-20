/* EvalsPanel/types — the owner of an Evals tab and the dialog the panel has open. */
import type { EvalCase } from "@devdigest/shared";

export interface EvalsPanelOwner {
  kind: "agent" | "skill";
  id: string;
  name: string;
  /** The skill's current version (the summary line of a skill run). */
  version?: number;
}

export type PanelDialog =
  | { kind: "run"; variant: "full" | "single_case"; caseId?: string; caseName?: string }
  | { kind: "delete"; target: EvalCase }
  | { kind: "cancel"; runId: string };
