/**
 * hooks/conventions — the extract result and an update land in the cache without a refetch.
 * Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionCandidate, ConventionList } from "@devdigest/shared";
import { queryKeys } from "./query-keys";
import { useConventions, useExtractConventions, useUpdateConvention } from "./conventions";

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

function cand(id: string, over: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id,
    rule: `rule ${id}`,
    evidence_path: "src/a.ts",
    evidence_snippet: "x",
    confidence: 0.9,
    accepted: false,
    rejected: false,
    category: null,
    evidence_start_line: null,
    evidence_end_line: null,
    ...over,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("conventions hooks", () => {
  it("useConventions is disabled without a repoId", () => {
    const calls = stubApi({});
    const { wrapper } = setup();
    renderHook(() => useConventions(""), { wrapper });
    expect(calls).toEqual([]);
  });

  it("useConventions loads the list", async () => {
    const list: ConventionList = { candidates: [cand("c1")], last_scan_at: null };
    stubApi({ "GET /repos/r1/conventions": () => list });
    const { wrapper } = setup();
    const { result } = renderHook(() => useConventions("r1"), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(list));
  });

  it("useUpdateConvention replaces the candidate in the cache without a refetch", async () => {
    const calls = stubApi({
      "PATCH /conventions/c1": () => cand("c1", { accepted: true }),
    });
    const { qc, wrapper } = setup();
    qc.setQueryData<ConventionList>(queryKeys.conventions("r1"), {
      candidates: [cand("c1"), cand("c2")],
      last_scan_at: "2026-01-01T00:00:00Z",
    });
    const { result } = renderHook(() => useUpdateConvention("r1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: "c1", patch: { decision: "accepted" } });
    });
    const cached = qc.getQueryData<ConventionList>(queryKeys.conventions("r1"))!;
    expect(cached.candidates.map((c) => [c.id, c.accepted])).toEqual([["c1", true], ["c2", false]]);
    expect(cached.last_scan_at).toBe("2026-01-01T00:00:00Z");
    expect(calls).toEqual(["PATCH /conventions/c1"]);
  });

  it("useExtractConventions puts the returned list in the cache", async () => {
    const list: ConventionList = { candidates: [cand("c9")], last_scan_at: "2026-02-02T00:00:00Z" };
    stubApi({ "POST /repos/r1/conventions/extract": () => list });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => useExtractConventions("r1"), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(qc.getQueryData(queryKeys.conventions("r1"))).toEqual(list);
  });
});
