/**
 * hooks/intent — GET never computes (a stored `null` is a valid answer); a recompute lands in the cache without a refetch.
 * Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrIntentRecord } from "@devdigest/shared";
import { queryKeys } from "./query-keys";
import { usePrIntent, useRecomputePrIntent } from "./intent";
import { useRefreshPrRuns } from "./reviews";

type Route = (init?: RequestInit) => unknown | Promise<unknown>;

function stubApi(routes: Record<string, Route>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      const route = routes[key];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      return new Response(JSON.stringify(await route(init)), { status: 200, headers: { "content-type": "application/json" } });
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

function record(over: Partial<PrIntentRecord> = {}): PrIntentRecord {
  return {
    intent: "Add a token-bucket rate limiter to the payments API.",
    in_scope: ["Limiter middleware"],
    out_of_scope: ["Per-user quotas"],
    confidence: "high",
    sources: [{ kind: "description", ref: "PR description", status: "read", chars: 120 }],
    pr_id: "p1",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    head_sha: "abc123",
    stale: false,
    updated_at: "2026-12-10T10:00:00Z",
    cost_usd: 0.0004,
    ...over,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("intent hooks", () => {
  it("usePrIntent is disabled without a prId", () => {
    const calls = stubApi({});
    const { wrapper } = setup();
    renderHook(() => usePrIntent(null), { wrapper });
    expect(calls).toEqual([]);
  });

  it("usePrIntent resolves to null when nothing is stored yet", async () => {
    stubApi({ "GET /pulls/p1/intent": () => null });
    const { wrapper } = setup();
    const { result } = renderHook(() => usePrIntent("p1"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it("usePrIntent returns the stored record", async () => {
    const rec = record();
    stubApi({ "GET /pulls/p1/intent": () => rec });
    const { wrapper } = setup();
    const { result } = renderHook(() => usePrIntent("p1"), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(rec));
  });

  it("useRecomputePrIntent puts the POST response in the cache without a refetch", async () => {
    const fresh = record({ intent: "Fresh intent." });
    const calls = stubApi({ "POST /pulls/p1/intent": () => fresh });
    const { qc, wrapper } = setup();
    qc.setQueryData<PrIntentRecord | null>(queryKeys.prIntent("p1"), null);
    const { result } = renderHook(() => useRecomputePrIntent("p1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(qc.getQueryData(queryKeys.prIntent("p1"))).toEqual(fresh);
    expect(calls).toEqual(["POST /pulls/p1/intent"]);
  });

  it("refreshAfterRun invalidates the intent query", () => {
    const { qc, wrapper } = setup();
    qc.setQueryData<PrIntentRecord | null>(queryKeys.prIntent("p1"), null);
    const { result } = renderHook(() => useRefreshPrRuns("p1"), { wrapper });
    act(() => result.current.refreshAfterRun());
    expect(qc.getQueryState(queryKeys.prIntent("p1"))?.isInvalidated).toBe(true);
  });
});
