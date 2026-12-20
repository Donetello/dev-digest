/**
 * hooks/eval — run start bodies and polling. Real QueryClient; only fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { EvalRun } from "@devdigest/shared";
import { toastsMutationError } from "../mutation-errors";
import { useEvalCases, useEvalDashboard, useEvalRun, useEvalRuns, useStartEvalRun } from "./eval";

const RUN: EvalRun = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_kind: "agent",
  owner_id: "a1",
  owner_name: "Security Reviewer",
  scope: "full",
  case_id: null,
  status: "running",
  error: null,
  started_at: "2026-05-29T09:14:00Z",
  finished_at: null,
  trials: 1,
  agent_version: 1,
  provider: "openai",
  model: "gpt-4.1",
  strategy: "single-pass",
  dataset_version: 1,
  case_trials_total: 2,
  case_trials_completed: 0,
  recall: null,
  precision: null,
  grounding_pass_rate: null,
  invalid_citations: 0,
  unlabelled: 0,
  cases_total: 2,
  cases_passed: 0,
  cases_error: 0,
  cost_usd: null,
  duration_ms: null,
};

type Call = { key: string; body: unknown };

function stubApi(routes: Record<string, (init?: RequestInit) => unknown>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = `${init?.method ?? "GET"} ${u.pathname}${u.search}`;
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const route = routes[key] ?? routes[`${init?.method ?? "GET"} ${u.pathname}`];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      return new Response(JSON.stringify(route(init)), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("useStartEvalRun", () => {
  it("posts an agent run to /agents/:id/eval-runs with trials and case_id only", async () => {
    const calls = stubApi({ "POST /agents/a1/eval-runs": () => RUN });
    const { wrapper } = setup();
    const { result } = renderHook(() => useStartEvalRun({ kind: "agent", id: "a1" }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ trials: 2, case_id: "c1" });
    });
    expect(calls.find((c) => c.key.startsWith("POST"))).toEqual({
      key: "POST /agents/a1/eval-runs",
      body: { trials: 2, case_id: "c1" },
    });
  });

  it("posts a skill run to /skills/:id/eval-runs with host_agent_id", async () => {
    const calls = stubApi({ "POST /skills/s1/eval-runs": () => ({ ...RUN, owner_kind: "skill", owner_id: "s1" }) });
    const { wrapper } = setup();
    const { result } = renderHook(() => useStartEvalRun({ kind: "skill", id: "s1" }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ trials: 1, host_agent_id: "host-1" });
    });
    expect(calls.find((c) => c.key.startsWith("POST"))).toEqual({
      key: "POST /skills/s1/eval-runs",
      body: { trials: 1, host_agent_id: "host-1" },
    });
  });

  it("refuses a skill run without a host and shows errors in place", async () => {
    const calls = stubApi({});
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => useStartEvalRun({ kind: "skill", id: "s1" }), { wrapper });
    await act(async () => {
      await expect(result.current.mutateAsync({ trials: 1 })).rejects.toThrow();
    });
    expect(calls).toHaveLength(0);
    expect(toastsMutationError(qc.getMutationCache().getAll()[0]?.meta)).toBe(false);
  });
});

describe("useEvalCases", () => {
  it("reads the owner's cases with the dataset version", async () => {
    const calls = stubApi({ "GET /eval-cases": () => ({ cases: [], dataset_version: 3 }) });
    const { wrapper } = setup();
    const { result } = renderHook(() => useEvalCases({ kind: "skill", id: "s1" }), { wrapper });
    await waitFor(() => expect(result.current.data?.dataset_version).toBe(3));
    expect(calls[0]!.key).toBe("GET /eval-cases?owner_kind=skill&owner_id=s1");
  });
});

describe("polling (A-H)", () => {
  it("refetches the run list every 2 s while a run is running", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    const calls = stubApi({
      "GET /eval-runs": () => {
        n += 1;
        return [n < 3 ? RUN : { ...RUN, status: "done" }];
      },
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => useEvalRuns({ kind: "agent", id: "a1" }), { wrapper });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await waitFor(() => expect(result.current.data?.[0]?.status).toBe("done"));
    const seen = calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(calls.length).toBe(seen); // stopped polling once nothing runs
  });

  it("refetches a running run until it ends, then invalidates the owner's cases, runs and dashboard", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let n = 0;
    const calls = stubApi({
      [`GET /eval-runs/${RUN.id}`]: () => {
        n += 1;
        return n < 2 ? RUN : { ...RUN, status: "done", case_trials_completed: 2 };
      },
      "GET /eval-cases": () => ({ cases: [], dataset_version: 1 }),
      "GET /eval-runs": () => [{ ...RUN, status: "done" }],
      "GET /eval/dashboard": () => ({ agents: [], recent_runs: [] }),
    });
    const { wrapper } = setup();
    // The owner's cases, runs and the dashboard are observed too: each refetches only when the run hook
    // refreshes it, so an extra GET is the observable proof.
    const view = renderHook(
      () => ({
        run: useEvalRun(RUN.id),
        cases: useEvalCases({ kind: "agent", id: "a1" }),
        runs: useEvalRuns({ kind: "agent", id: "a1" }),
        dashboard: useEvalDashboard(),
      }),
      { wrapper },
    );
    await waitFor(() => expect(view.result.current.run.data?.status).toBe("running"));
    await waitFor(() => expect(view.result.current.cases.data).toBeDefined());
    await waitFor(() => expect(view.result.current.runs.data).toBeDefined());
    await waitFor(() => expect(view.result.current.dashboard.data).toBeDefined());
    const count = (prefix: string) => calls.filter((c) => c.key.startsWith(prefix)).length;
    const before = { cases: count("GET /eval-cases"), runs: count("GET /eval-runs?"), dash: count("GET /eval/dashboard") };

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await waitFor(() => expect(view.result.current.run.data?.status).toBe("done"));
    await waitFor(() => expect(count("GET /eval-cases")).toBeGreaterThan(before.cases));
    await waitFor(() => expect(count("GET /eval-runs?")).toBeGreaterThan(before.runs));
    await waitFor(() => expect(count("GET /eval/dashboard")).toBeGreaterThan(before.dash));
  });
});
