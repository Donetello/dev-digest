import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type { EvalDashboard, EvalDashboardAgent } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { evalRun, renderEval, stubFetch } from "@/test/eval-fixtures";
import { EvalDashboardView } from "./EvalDashboardView";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockClear();
});

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function agent(n: number, over: Partial<EvalDashboardAgent> = {}): EvalDashboardAgent {
  return {
    id: ID(n),
    name: `Agent ${n}`,
    model: "gpt-4.1",
    enabled: true,
    cases_total: 4,
    last_run: null,
    spark: [],
    ...over,
  };
}

function open(dashboard: EvalDashboard, extra: Parameters<typeof stubFetch>[0] = {}) {
  const calls = stubFetch({ "GET /eval/dashboard": () => dashboard, ...extra });
  renderEval(
    <ToastProvider>
      <EvalDashboardView />
    </ToastProvider>,
  );
  return calls;
}

const cardOf = async (name: string) => (await screen.findByRole("link", { name: new RegExp(name) })).closest("li")!;

describe("EvalDashboardView cards", () => {
  it("shows the values of the last run, a disabled tag, and the two empty states", async () => {
    const run = evalRun({ owner_id: ID(1), agent_version: 7, cases_passed: 17, cases_total: 20 });
    open({
      agents: [
        agent(1, { last_run: run, spark: [{ recall: 0.7, precision: 0.8, grounding_pass_rate: 0.9 }, { recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95 }] }),
        agent(2, { cases_total: 0, enabled: false }),
        agent(3),
      ],
      recent_runs: [],
    });
    const first = within(await cardOf("Agent 1"));
    expect(first.getByText(/Last run v7/)).toHaveTextContent("17/20 pass");
    expect(first.getByText(/82%/)).toBeInTheDocument();
    expect(first.getByText(/91%/)).toBeInTheDocument();
    expect(first.getByText(/95%/)).toBeInTheDocument();
    const second = within(await cardOf("Agent 2"));
    expect(second.getByText("disabled")).toBeInTheDocument();
    expect(second.getByText("No eval cases · Add cases in the agent's Evals tab")).toBeInTheDocument();
    expect(within(await cardOf("Agent 3")).getByText("No runs yet")).toBeInTheDocument();
    expect((await cardOf("Agent 1")).querySelector("a")).toHaveAttribute("href", `/eval/${ID(1)}`);
  });

  it("shows the empty states for no agents and for no runs", async () => {
    open({ agents: [], recent_runs: [] });
    expect(await screen.findByText("No agents yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create agent" }));
    expect(push).toHaveBeenCalledWith("/agents");
    cleanup();
    open({ agents: [agent(1)], recent_runs: [] });
    expect(await screen.findByText("No runs yet. Create an eval case and run it.")).toBeInTheDocument();
  });
});

describe("EvalDashboardView recent runs", () => {
  it("shows running, failed and cancelled rows without metrics", async () => {
    open({
      agents: [agent(1)],
      recent_runs: [
        evalRun({ id: ID(4), owner_id: ID(1), owner_name: "Agent 1", status: "running", case_trials_completed: 3, case_trials_total: 8, recall: null }),
        evalRun({ id: ID(5), owner_id: ID(1), owner_name: "Agent 1", status: "failed", error: "provider down", recall: null }),
        evalRun({ id: ID(6), owner_id: ID(1), owner_name: "Agent 1", status: "cancelled", recall: null }),
        evalRun({ id: ID(7), owner_id: ID(1), owner_name: "Agent 1", recall: 0.82 }),
      ],
    });
    const table = await screen.findByRole("table", { name: "Recent eval runs of all agents" });
    expect(within(table).getByText("Running 3/8")).toBeInTheDocument();
    expect(within(table).getByText(/failed/)).toHaveAttribute("title", "provider down");
    expect(within(table).getByText(/cancelled/)).toBeInTheDocument();
    expect(within(table).getByText("82%")).toBeInTheDocument();
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]!).getAllByText("—")).toHaveLength(3);
  });
});

describe("EvalDashboardView Run all agents", () => {
  const dashboard: EvalDashboard = {
    agents: [agent(1, { cases_total: 5 }), agent(2, { cases_total: 3 }), agent(3, { enabled: false }), agent(4, { cases_total: 0 })],
    recent_runs: [],
  };

  it("confirms with the counts, posts, toasts and labels every skipped agent", async () => {
    const dash: EvalDashboard = {
      agents: [...dashboard.agents, agent(5, { cases_total: 60 }), agent(6), agent(7)],
      recent_runs: [],
    };
    const calls = open(dash, {
      "POST /eval-runs/all-agents": () => ({
        started: [evalRun({ id: ID(8) }), evalRun({ id: ID(9) })],
        skipped: [
          { agent_id: ID(3), name: "Agent 3", reason: "disabled" },
          { agent_id: ID(4), name: "Agent 4", reason: "no_cases" },
          { agent_id: ID(5), name: "Agent 5", reason: "too_many_cases" },
          { agent_id: ID(6), name: "Agent 6", reason: "llm_key_missing" },
          { agent_id: ID(7), name: "Agent 7", reason: "running" },
        ],
      }),
    });
    await screen.findByText("Agent 1");
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    const dialog = screen.getByRole("dialog", { name: "Run all agents?" });
    expect(dialog).toHaveTextContent(
      "4 agents · 16 cases · 16 review calls with 1 trial. Agents that are disabled, have no cases, have more than 50 cases, have no API key or are already running are skipped.",
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Run" }));
    expect(await screen.findByText("Started 2 runs, skipped 5")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/eval-runs/all-agents")).toBe(true);
    for (const label of ["disabled", "no cases", "too many cases", "no API key", "already running"]) {
      expect(screen.getByText(`Skipped: ${label}`)).toBeInTheDocument();
    }
  });

  it("starts nothing when the confirmation is cancelled with Escape", async () => {
    const calls = open(dashboard);
    await screen.findByText("Agent 1");
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
});
