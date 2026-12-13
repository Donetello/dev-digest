/**
 * hooks/blast — GET /pulls/:id/blast. Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePrBlast, type PrBlastRadius } from "./blast";
import { queryKeys } from "./query-keys";

const BLAST: PrBlastRadius = {
  changed_symbols: [{ name: "rateLimit", file: "src/lib/rate.ts", kind: "function" }],
  downstream: [
    {
      symbol: "rateLimit",
      callers: [{ name: "listItems", file: "src/api/items.ts", line: 23 }],
      endpoints_affected: ["GET /api/items"],
      crons_affected: [],
    },
  ],
  summary: "1 changed symbol, 1 caller, 1 endpoint affected",
  degraded: false,
  reason: null,
  stats: { symbols: 1, callers: 1, endpoints: 1, crons: 0 },
  indexed_sha: "abc123",
};

function stubFetch() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
      return Response.json(BLAST);
    }),
  );
  return calls;
}

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("usePrBlast", () => {
  it("is disabled without a prId", () => {
    const calls = stubFetch();
    renderHook(() => usePrBlast(null), { wrapper });
    expect(calls).toEqual([]);
  });

  it("fetches GET /pulls/:id/blast and returns the body as is", async () => {
    const calls = stubFetch();
    const { result } = renderHook(() => usePrBlast("p1"), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(BLAST));
    expect(calls).toEqual(["GET /pulls/p1/blast"]);
  });

  it("keys the cache by PR", () => {
    expect(queryKeys.prBlast("p1")).toEqual(["pr-blast", "p1"]);
  });
});
