import { z } from 'zod';
import {
  AgentRunEstimate,
  MultiAgentRun,
  MultiAgentRunStart,
  MultiAgentRunStarted,
  MultiAgentRunSummary,
} from '@devdigest/shared';
import type { AgentEstimate } from './domain/estimate.js';
import type { MultiRunSummaryView, MultiRunView, StartedMultiRun } from './domain/view.js';

export { AgentRunEstimate, MultiAgentRun, MultiAgentRunStart, MultiAgentRunStarted, MultiAgentRunSummary };

/** Query of `GET /repos/:id/multi-agent-runs`. */
export const MultiRunListQuery = z.object({ pr_id: z.string().uuid().optional() });

export function toMultiRunDto(view: MultiRunView): MultiAgentRun {
  return {
    id: view.id,
    pr_id: view.prId,
    pr_number: view.prNumber,
    ran_at: view.ranAt.toISOString(),
    agent_count: view.columns.length,
    status: view.status,
    head_sha: view.headSha,
    head_changed: view.headChanged,
    total_duration_ms: view.totalDurationMs,
    total_cost_usd: view.totalCostUsd,
    cost_complete: view.costComplete,
    columns: view.columns.map((c) => ({
      run_id: c.runId,
      agent_id: c.agentId,
      agent_name: c.agentName,
      provider: c.provider,
      model: c.model,
      status: c.status,
      phase: c.phase,
      verdict: c.verdict,
      score: c.score,
      summary: c.summary,
      duration_ms: c.durationMs,
      cost_usd: c.costUsd,
      error: c.error,
      grounding: c.grounding,
      findings:
        c.findings?.map((f) => ({
          id: f.id,
          review_id: f.reviewId,
          severity: f.severity,
          category: f.category,
          title: f.title,
          file: f.file,
          start_line: f.startLine,
          end_line: f.endLine,
          rationale: f.rationale,
          suggestion: f.suggestion,
          confidence: f.confidence,
          kind: f.kind,
          accepted_at: f.acceptedAt?.toISOString() ?? null,
          dismissed_at: f.dismissedAt?.toISOString() ?? null,
          learned: f.learned,
        })) ?? null,
    })),
    locations: view.locations.map((l) => ({
      file: l.file,
      start_line: l.startLine,
      end_line: l.endLine,
      title: l.title,
      is_conflict: l.isConflict,
      groups: l.groups.map((g) => ({ finding_ids: g.findingIds })),
      takes: l.takes.map((take) => ({
        run_id: take.runId,
        agent_name: take.agentName,
        state: take.state,
        severity: take.severity,
        finding_ids: take.findingIds,
      })),
    })),
  };
}

export function toMultiRunSummaryDto(run: MultiRunSummaryView): MultiAgentRunSummary {
  return {
    id: run.id,
    pr_id: run.prId,
    pr_number: run.prNumber,
    ran_at: run.ranAt.toISOString(),
    status: run.status,
    agent_count: run.agentCount,
    total_duration_ms: run.totalDurationMs,
    total_cost_usd: run.totalCostUsd,
    cost_complete: run.costComplete,
  };
}

export function toEstimateDto(e: AgentEstimate): AgentRunEstimate {
  return {
    agent_id: e.agentId,
    duration_ms: e.durationMs,
    cost_usd: e.costUsd,
    runs_used: e.runsUsed,
  };
}

export function toStartedDto(started: StartedMultiRun): MultiAgentRunStarted {
  return {
    id: started.id,
    pr_id: started.prId,
    runs: started.runs.map((r) => ({ run_id: r.runId, agent_id: r.agentId, agent_name: r.agentName })),
  };
}
