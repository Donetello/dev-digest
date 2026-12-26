import type { AgentPerf, AgentPerfRow, AgentStats, PerfTotals } from "@devdigest/shared";

export const totals = (over: Partial<PerfTotals> = {}): PerfTotals => ({
  runs: 4,
  failed: 0,
  cancelled: 0,
  ci: 0,
  total_cost_usd: 0.04,
  billed_cost_usd: 0.04,
  runs_with_cost: 4,
  runs_billed: 4,
  avg_cost_usd: 0.01,
  avg_duration_ms: 6200,
  findings: 20,
  accepted: 9,
  dismissed: 3,
  accept_rate: 0.75,
  small_sample: false,
  last_run_at: "2026-12-20T10:00:00.000Z",
  ...over,
});

export const NO_RUNS = totals({
  runs: 0, total_cost_usd: null, billed_cost_usd: 0, runs_with_cost: 0, runs_billed: 0, avg_cost_usd: null,
  avg_duration_ms: null, findings: 0, accepted: 0, dismissed: 0, accept_rate: null, last_run_at: null,
});

export const row = (id: string, over: Partial<AgentPerfRow> = {}): AgentPerfRow => ({
  ...totals(),
  key: id,
  agent_id: id,
  agent_name: id,
  ...over,
});

export const perf = (over: Partial<AgentPerf> = {}): AgentPerf => ({
  period: { from: "2026-11-27T00:00:00.000Z", to: null },
  min_decisions: 10,
  totals: totals(),
  previous_cost_usd: null,
  runs_trend: [0, 1, 3],
  most_active: { agent_id: "Security", agent_name: "Security", runs: 4, tied_with: 0 },
  agents: [row("Security")],
  cost_by_agent: [{ key: "Security", label: "Security", cost_usd: 0.04, source: "billed" }],
  cost_by_model: [{ key: "m1", label: "m1", cost_usd: 0.04, source: "billed" }],
  latest_run_at: "2026-12-20T10:00:00.000Z",
  ...over,
});

export const stats = (over: Partial<AgentStats> = {}): AgentStats => ({
  period: { from: "2026-11-27T00:00:00.000Z", to: null },
  min_decisions: 10,
  totals: totals(),
  latest_run_at: "2026-12-20T10:00:00.000Z",
  findings_by_severity: [{ key: "WARNING", count: 20 }],
  findings_by_category: [{ key: "bug", count: 20 }],
  history: [
    {
      id: "run1", ran_at: "2026-12-20T10:00:00.000Z", status: "done", source: "local", model: "m1", duration_ms: 6200,
      tokens_in: 1000, tokens_out: 234, cost_usd: 0.01, cost_source: "billed", findings: 5, repo_id: "r1", pr_number: 7,
      github_url: null,
    },
  ],
  ...over,
});
