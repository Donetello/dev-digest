import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { ToastProvider } from "@/lib/toast";
import { evalRun, renderEval, stubFetch, type Route } from "@/test/eval-fixtures";
import { AgentEvalView } from "./AgentEvalView";

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  nav.replace.mockClear();
  nav.search = "";
});

const AGENTS = [
  { id: "a1", name: "Security Reviewer", model: "gpt-4.1", provider: "openai", version: 7, enabled: true, strategy: "single-pass", skill_count: 0 },
  { id: "a2", name: "Perf Reviewer", model: "gpt-4.1", provider: "openai", version: 2, enabled: true, strategy: "single-pass", skill_count: 0 },
];

function open(agentId: string, routes: Record<string, Route> = {}) {
  return stubFetch({
    "GET /agents": () => AGENTS,
    "GET /eval-cases": () => ({ cases: new Array(20).fill(0).map((_, i) => ({ id: String(i) })), dataset_version: 7 }),
    "GET /eval-runs": () => [],
    ...routes,
  }) && renderEval(
    <ToastProvider>
      <AgentEvalView agentId={agentId} />
    </ToastProvider>,
  );
}

describe("AgentEvalView", () => {
  it("rewrites the URL when the period or the agent changes", async () => {
    open("a1", { "GET /eval-runs": () => [evalRun({ owner_id: "a1" })] });
    const period = await screen.findByRole("combobox", { name: "Period" });
    expect(period).toHaveValue("30d");
    fireEvent.change(period, { target: { value: "7d" } });
    expect(nav.replace).toHaveBeenCalledWith("/eval/a1?period=7d");
    fireEvent.change(screen.getByRole("combobox", { name: "Agent" }), { target: { value: "a2" } });
    expect(nav.replace).toHaveBeenCalledWith("/eval/a2?period=30d");
  });

  it("shows the subtitle and the dip banner of two runs on one dataset", async () => {
    nav.search = "period=all";
    open("a1", {
      "GET /eval-runs": () => [
        evalRun({ id: "11111111-1111-4111-8111-111111111111", started_at: "2026-05-20T09:00:00Z", recall: 0.78, precision: 0.93, grounding_pass_rate: 0.95, dataset_version: 7 }),
        evalRun({ id: "22222222-2222-4222-8222-222222222222", started_at: "2026-05-29T09:00:00Z", recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, dataset_version: 7 }),
      ],
    });
    expect(await screen.findByText(/Regression harness · 2 runs on the 20-case set \(dataset v7\)/)).toBeInTheDocument();
    expect(screen.getByText("Precision dipped 2pts on v7. Recall up.")).toBeInTheDocument();
  });

  it("shows a '← All agents' link to /eval above the title", async () => {
    open("a1", { "GET /eval-runs": () => [evalRun({ owner_id: "a1" })] });
    const back = await screen.findByRole("link", { name: "← All agents" });
    expect(back).toHaveAttribute("href", "/eval");
    const title = screen.getByRole("heading", { level: 1 });
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("says the agent is not found, with a link to /eval", async () => {
    open("zzz");
    expect(await screen.findByText("Agent not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the Eval Dashboard" })).toHaveAttribute("href", "/eval");
  });

  it("offers all time when the period is empty but the agent has runs", async () => {
    open("a1", {
      "GET /eval-runs": (c) => (c.search.includes("since=") ? [] : [evalRun({ owner_id: "a1" })]),
    });
    expect(await screen.findByText("No runs in the last 30 days.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all time" }));
    expect(nav.replace).toHaveBeenCalledWith("/eval/a1?period=all");
  });

  it("says there are no runs yet when the agent never ran", async () => {
    open("a1");
    await waitFor(() => expect(screen.getByText("No runs yet.")).toBeInTheDocument());
  });
});
