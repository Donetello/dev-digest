/**
 * A multi-agent run as it is read: the stored rows in, the columns, locations and totals out.
 * Pure and computed on every read.
 */
import type { Severity } from '@devdigest/shared';
import { compareFindings, type ComparedLocation } from './compare.js';
import { runTotals, type RunTotals } from './totals.js';

export type ColumnStatus = 'running' | 'done' | 'failed' | 'cancelled';
export type RunPhase = 'preparing' | 'reviewing';

export interface StoredFinding {
  id: string;
  reviewId: string;
  severity: Severity;
  category: string;
  title: string;
  file: string;
  startLine: number;
  endLine: number;
  rationale: string;
  suggestion: string | null;
  confidence: number;
  kind: string | null;
  acceptedAt: Date | null;
  dismissedAt: Date | null;
  /** A learning made from this finding exists. */
  learned: boolean;
}

export interface StoredAgentRun {
  runId: string;
  agentId: string | null;
  /** The name at the start, else the agent's current one. */
  agentName: string | null;
  provider: string | null;
  model: string | null;
  status: string | null;
  durationMs: number | null;
  costUsd: number | null;
  error: string | null;
  grounding: string | null;
  score: number | null;
  /** The newest review of the run; null when there is none. */
  review: { verdict: string | null; summary: string | null; findings: StoredFinding[] } | null;
}

export interface StoredMultiRun {
  id: string;
  prId: string;
  prNumber: number;
  ranAt: Date;
  headSha: string;
  /** The head commit of the PR in DevDigest now. */
  prHeadSha: string;
  /** In the order of the columns. */
  runs: StoredAgentRun[];
}

export interface ColumnView extends Omit<StoredAgentRun, 'status' | 'review'> {
  status: ColumnStatus;
  phase: RunPhase | null;
  verdict: string | null;
  summary: string | null;
  /** Null: there is no result (not done, or the review was deleted). */
  findings: StoredFinding[] | null;
}

export interface MultiRunView extends RunTotals {
  id: string;
  prId: string;
  prNumber: number;
  ranAt: Date;
  headSha: string;
  headChanged: boolean;
  columns: ColumnView[];
  locations: ComparedLocation[];
}

/** What a list says about a multi-agent run before its totals. */
export interface MultiRunHead {
  id: string;
  prId: string;
  prNumber: number;
  ranAt: Date;
}

export interface MultiRunSummaryView extends MultiRunHead, RunTotals {
  agentCount: number;
}

/** A multi-agent run that was accepted. */
export interface StartedMultiRun {
  id: string;
  prId: string;
  runs: { runId: string; agentId: string; agentName: string }[];
}

const SEVERITY_ORDER: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

/** A stored status the run never had reads as a failure. */
function columnStatus(raw: string | null): ColumnStatus {
  return raw === 'running' || raw === 'done' || raw === 'cancelled' ? raw : 'failed';
}

function inColumnOrder(findings: StoredFinding[]): StoredFinding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.file.localeCompare(b.file) ||
      a.startLine - b.startLine,
  );
}

/**
 * `phaseOf` must hold what the process knew BEFORE `run` was read: a run that is still `running`
 * without a phase is just ending and counts as reviewing.
 */
export function buildMultiRunView(
  run: StoredMultiRun,
  phaseOf: (runId: string) => RunPhase | null,
): MultiRunView {
  const columns = run.runs.map(({ review, ...stored }): ColumnView => {
    const status = columnStatus(stored.status);
    const result = status === 'done' ? review : null;
    return {
      ...stored,
      status,
      phase: status === 'running' ? (phaseOf(stored.runId) ?? 'reviewing') : null,
      verdict: result?.verdict ?? null,
      summary: result?.summary ?? null,
      findings: result ? inColumnOrder(result.findings) : null,
    };
  });

  const locations = compareFindings(
    columns.map((c) => ({
      runId: c.runId,
      agentName: c.agentName,
      state: c.status === 'running' ? 'running' : c.findings ? 'result' : 'no_result',
    })),
    columns.flatMap((c) => (c.findings ?? []).map((f) => ({ ...f, runId: c.runId }))),
  );

  return {
    ...runTotals(columns),
    id: run.id,
    prId: run.prId,
    prNumber: run.prNumber,
    ranAt: run.ranAt,
    headSha: run.headSha,
    headChanged: run.prHeadSha !== run.headSha,
    columns,
    locations,
  };
}
