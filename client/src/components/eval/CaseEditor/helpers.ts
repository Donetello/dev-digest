/* CaseEditor/helpers — the Expected output text: parsing it into expectations and the shape errors
   the editor shows. The text of a message is built by the component from `issue` (next-intl). */
import { EVAL_LIMITS, EvalExpectationInput } from "@devdigest/shared";
import type { EvalCase } from "@devdigest/shared";
import { ApiError } from "@/lib/api";
import type { CaseDiffFile } from "../case-diff";
import { formatUsd } from "../helpers";

/** What "+ Finding skeleton" appends (the contract needs `kind` and `end_line`). */
export const FINDING_SKELETON: EvalExpectationInput = { kind: "must_find", file: "", start_line: 1, end_line: 1 };

export type ExpectedOutputIssue =
  | { kind: "syntax"; line: number }
  | { kind: "not_array" }
  | { kind: "too_many"; max: number }
  | { kind: "item"; index: number; field: string; problem: string };

export type ParsedExpectedOutput =
  | { ok: true; items: EvalExpectationInput[] }
  | { ok: false; issue: ExpectedOutputIssue };

/** The 1-based line of a JSON syntax error, from the engine's message ("line 3" or "position 41"). */
function errorLine(text: string, message: string): number {
  const line = /line (\d+)/.exec(message);
  if (line) return Number(line[1]);
  const pos = /position (\d+)/.exec(message);
  if (pos) return text.slice(0, Number(pos[1])).split("\n").length;
  return 1;
}

/** Parse the Expected output: a JSON array of at most 50 expectations; the first problem is reported. */
export function parseExpectedOutput(text: string): ParsedExpectedOutput {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { ok: false, issue: { kind: "syntax", line: errorLine(text, e instanceof Error ? e.message : "") } };
  }
  if (!Array.isArray(value)) return { ok: false, issue: { kind: "not_array" } };
  if (value.length > EVAL_LIMITS.maxExpectations) {
    return { ok: false, issue: { kind: "too_many", max: EVAL_LIMITS.maxExpectations } };
  }
  const items: EvalExpectationInput[] = [];
  for (let i = 0; i < value.length; i++) {
    const parsed = EvalExpectationInput.safeParse(value[i]);
    if (!parsed.success) {
      const first = parsed.error.issues[0]!;
      return {
        ok: false,
        issue: { kind: "item", index: i + 1, field: String(first.path[0] ?? "item"), problem: first.message },
      };
    }
    items.push(parsed.data);
  }
  return { ok: true, items };
}

/** The editable text of a case's stored expectations. */
export function expectationsText(expectations: EvalCase["expectations"]): string {
  return JSON.stringify(expectations, null, 2);
}

/** Append the skeleton to the text of a valid array; an invalid text is kept as it is. */
export function appendSkeleton(text: string): string {
  const parsed = parseExpectedOutput(text);
  if (!parsed.ok) return text;
  return JSON.stringify([...parsed.items, FINDING_SKELETON], null, 2);
}

/** Whether a failed read says the thing does not exist (404 / `not_found`), as opposed to any other error. */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.code === "not_found");
}

/** Added and removed line counts per file (the Case Editor's Files tab). */
export function diffFileStats(files: readonly CaseDiffFile[]): { path: string; added: number; removed: number }[] {
  return files.map((f) => ({
    path: f.path,
    added: f.lines.filter((l) => l.kind === "add").length,
    removed: f.lines.filter((l) => l.kind === "del").length,
  }));
}

/** "1.8" for 1800 ms; null when unknown. */
export function formatSeconds(ms: number | null | undefined): string | null {
  return ms == null ? null : (ms / 1000).toFixed(1);
}

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** The message under Expected output for a shape problem of its text. */
export function issueMessage(t: Translate, issue: ExpectedOutputIssue): string {
  switch (issue.kind) {
    case "syntax":
      return t("caseEditor.errors.syntax", { line: issue.line });
    case "not_array":
      return t("caseEditor.errors.notArray");
    case "too_many":
      return t("caseEditor.errors.tooMany", { max: issue.max });
    case "item":
      return t("caseEditor.errors.item", { index: issue.index, field: issue.field, problem: issue.problem });
  }
}

/** The one-line "Last run" summary of a case. */
export function lastRunText(t: Translate, last: EvalCase["last_result"] | undefined): string {
  if (!last || last.status === "never_run") return t("caseEditor.lastRun.never");
  if (last.status === "stale") return t("caseEditor.lastRun.stale");
  if (last.status === "error") return t("caseEditor.lastRun.errored", { error: last.error ?? "" });
  const seconds = formatSeconds(last.duration_ms);
  return [
    t(last.status === "passed" ? "caseEditor.lastRun.passed" : "caseEditor.lastRun.failed"),
    t("caseEditor.lastRun.summary", { expected: last.expected, got: last.got }),
    ...(seconds != null ? [`${seconds}s`] : []),
    formatUsd(last.cost_usd),
  ].join(" · ");
}

/** Where the case came from: written by hand, or from a finding (which may be gone). */
export function sourceText(t: Translate, source: EvalCase["source"] | undefined): string {
  if (!source || source.kind === "manual") return t("caseEditor.source.manual");
  if (source.available) return t("caseEditor.source.finding", { repo: source.repo ?? "", pr: source.pr_number ?? "" });
  return t("caseEditor.source.deleted");
}
