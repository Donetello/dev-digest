/**
 * hooks/smart-diff — GET /pulls/:id/smart-diff; refreshed after a run settles and after a finding action.
 * Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SmartDiffResponse } from "@devdigest/shared";
import { usePrSmartDiff } from "./smart-diff";
import { useRefreshPrRuns, useFindingAction } from "./reviews";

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

const SMART: SmartDiffResponse = {
  groups: [{ role: "core", files: [{ path: "src/app.ts", additions: 3, deletions: 1, finding_lines: [9] }] }],
  split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usePrSmartDiff", () => {
  it("is disabled without a prId", () => {
    const calls = stubApi({});
    const { wrapper } = setup();
    renderHook(() => usePrSmartDiff(null), { wrapper });
    expect(calls).toEqual([]);
  });

  it("fetches the grouping and is refetched after a run settles and after a finding action", async () => {
    const calls = stubApi({
      "GET /pulls/p1/smart-diff": () => SMART,
      "POST /findings/f1/dismiss": () => ({ finding: {} }),
    });
    const { wrapper } = setup();
    const { result } = renderHook(
      () => ({ smart: usePrSmartDiff("p1"), refresh: useRefreshPrRuns("p1"), action: useFindingAction() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.smart.data).toEqual(SMART));
    const count = () => calls.filter((c) => c === "GET /pulls/p1/smart-diff").length;
    expect(count()).toBe(1);

    act(() => result.current.refresh.refreshAfterRun());
    await waitFor(() => expect(count()).toBe(2));

    await act(async () => {
      await result.current.action.mutateAsync({ findingId: "f1", action: "dismiss", prId: "p1" });
    });
    await waitFor(() => expect(count()).toBe(3));
  });
});
