/** Data of the results page's tests. */
import type { AgentColumn, AgentColumnFinding, Location, MultiAgentRun } from "@devdigest/shared";

export const finding = (id: string, over: Partial<AgentColumnFinding> = {}): AgentColumnFinding => ({
  id,
  review_id: `review-${id}`,
  severity: "WARNING",
  category: "bug",
  title: `Title ${id}`,
  file: "src/config.ts",
  start_line: 12,
  end_line: 12,
  rationale: `Rationale ${id}`,
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  accepted_at: null,
  dismissed_at: null,
  learned: false,
  ...over,
});

export const column = (run_id: string, name: string, over: Partial<AgentColumn> = {}): AgentColumn => ({
  run_id,
  agent_id: `agent-${run_id}`,
  agent_name: name,
  provider: "openai",
  model: "gpt-4.1",
  status: "done",
  phase: null,
  verdict: "comment",
  score: 38,
  summary: `Summary of ${name}.`,
  duration_ms: 28_400,
  cost_usd: 0.006,
  error: null,
  grounding: "1/1 passed",
  findings: [],
  ...over,
});

export const location = (over: Partial<Location> = {}): Location => ({
  file: "src/config.ts",
  start_line: 12,
  end_line: 12,
  title: "Hardcoded key",
  is_conflict: false,
  groups: [],
  takes: [],
  ...over,
});

export const HEAD = "a1b2c3d4e5f6";

export const multiRun = (columns: AgentColumn[], over: Partial<MultiAgentRun> = {}): MultiAgentRun => {
  const running = columns.some((c) => c.status === "running");
  return {
    id: "m1",
    pr_id: "p1",
    pr_number: 482,
    ran_at: "2026-12-22T14:05:00.000Z",
    agent_count: columns.length,
    status: running ? "running" : "finished",
    head_sha: HEAD,
    head_changed: false,
    total_duration_ms: running ? null : 41_000,
    total_cost_usd: running ? null : 0.0123,
    cost_complete: true,
    columns,
    locations: [],
    ...over,
  };
};
