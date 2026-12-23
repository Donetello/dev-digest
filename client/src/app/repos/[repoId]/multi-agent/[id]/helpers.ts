/** Pure helpers of the multi-agent results page. */
import type { AgentColumn, AgentColumnFinding, FindingRecord, MultiAgentRun } from "@devdigest/shared";
import { AGENT_COLORS, SEVERITY_RANK } from "./constants";

/** For each finding with a group of several agents: the names of the other agents, in column order. */
export function alsoFlaggedBy(run: MultiAgentRun, fallbackName: string): Map<string, string[]> {
  const runOfFinding = new Map<string, string>();
  for (const column of run.columns) {
    for (const f of column.findings ?? []) runOfFinding.set(f.id, column.run_id);
  }
  const out = new Map<string, string[]>();
  for (const location of run.locations) {
    for (const group of location.groups) {
      const inGroup = new Set(group.finding_ids.map((id) => runOfFinding.get(id)));
      for (const id of group.finding_ids) {
        const own = runOfFinding.get(id);
        const others = run.columns
          .filter((c) => c.run_id !== own && inGroup.has(c.run_id))
          .map((c) => c.agent_name ?? fallbackName);
        if (others.length > 0) out.set(id, others);
      }
    }
  }
  return out;
}

export type ColumnNoteKey =
  | "column.preparing"
  | "column.reviewing"
  | "column.noFindings"
  | "column.deleted"
  | "column.noError"
  | "column.stopped";

/** The text of a column that shows no findings; null when it shows findings or the run's own error. */
export function columnNote(column: AgentColumn): ColumnNoteKey | null {
  switch (column.status) {
    case "running":
      return column.phase === "preparing" ? "column.preparing" : "column.reviewing";
    case "failed":
      return column.error ? null : "column.noError";
    case "cancelled":
      return "column.stopped";
    case "done":
      if (column.findings === null) return "column.deleted";
      return column.findings.length === 0 ? "column.noFindings" : null;
  }
}

/** By severity, then file and line. */
export function sortFindings(findings: AgentColumnFinding[]): AgentColumnFinding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      a.file.localeCompare(b.file) ||
      a.start_line - b.start_line,
  );
}

/** A column finding as the shared finding card and trace drawer take it. A column types the
 *  category and the kind as plain strings, so they are cast here and nowhere else. */
export function toFindingRecord(finding: AgentColumnFinding): FindingRecord {
  const { learned: _learned, category, kind, ...rest } = finding;
  return {
    ...rest,
    category: category as FindingRecord["category"],
    kind: kind as FindingRecord["kind"],
    trifecta_components: null,
    evidence: null,
  };
}

export function agentColor(index: number): string {
  return AGENT_COLORS[index % AGENT_COLORS.length]!;
}

/** The view state the address of the results page holds. */
export interface ResultsParams {
  view?: "columns" | "tabs" | null;
  agent?: string | null;
  finding?: string | null;
  trace?: string | null;
}

/** Columns is the default view, so it is not written. */
export function resultsHref(repoId: string, id: string, params: ResultsParams = {}): string {
  const query = new URLSearchParams();
  if (params.view === "tabs") query.set("view", "tabs");
  if (params.agent) query.set("agent", params.agent);
  if (params.finding) query.set("finding", params.finding);
  if (params.trace) query.set("trace", params.trace);
  const search = query.toString();
  return `/repos/${repoId}/multi-agent/${id}${search ? `?${search}` : ""}`;
}

/** Configure run with the PR and the existing agents of a run; without a run nothing is chosen. */
export function newReviewHref(repoId: string, run?: MultiAgentRun | null): string {
  const query = new URLSearchParams();
  if (run?.pr_number != null) query.set("pr", String(run.pr_number));
  const agents = (run?.columns ?? []).flatMap((c) => (c.agent_id ? [c.agent_id] : []));
  if (agents.length > 0) query.set("agents", agents.join(","));
  const search = query.toString();
  return `/repos/${repoId}/multi-agent/new${search ? `?${search}` : ""}`;
}
