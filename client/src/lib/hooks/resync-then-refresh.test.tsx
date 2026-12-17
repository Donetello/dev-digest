import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RESYNC_POLL_LIMIT_MS, useResyncThenRefresh } from "./resync-then-refresh";

function stubApi(state: { updatedAt: string | null }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      if (key === "GET /repos/r1/index-state") {
        return Response.json({ status: "full", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt: state.updatedAt });
      }
      if (key === "POST /repos/r1/resync") return Response.json({ status: "accepted" });
      return new Response("{}", { status: 404 });
    }),
  );
}

function setup(onFinished: () => void, onTimeout?: () => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => useResyncThenRefresh("r1", true, onFinished, { onTimeout }), {
    wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useResyncThenRefresh", () => {
  it("ends on a new updatedAt, and can start again", async () => {
    const state = { updatedAt: "t1" as string | null };
    stubApi(state);
    const onFinished = vi.fn();
    const { result } = setup(onFinished);
    await new Promise((r) => setTimeout(r, 50));

    act(() => result.current.start());
    expect(result.current.running).toBe(true);
    state.updatedAt = "t2";
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1), { timeout: 5000 });
    expect(result.current.running).toBe(false);

    act(() => result.current.start());
    expect(result.current.running).toBe(true);
  });

  it("takes the first observed value as baseline when none was known at the start", async () => {
    const state = { updatedAt: null as string | null };
    stubApi(state);
    const onFinished = vi.fn();
    const { result } = setup(onFinished);
    await new Promise((r) => setTimeout(r, 50));
    act(() => result.current.start());
    state.updatedAt = "t1";
    await new Promise((r) => setTimeout(r, 1800));
    expect(onFinished).not.toHaveBeenCalled();
    state.updatedAt = "t2";
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1), { timeout: 5000 });
  });

  it("times out after 120 s without a change", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubApi({ updatedAt: "t1" });
    const onFinished = vi.fn();
    const onTimeout = vi.fn();
    const { result } = setup(onFinished, onTimeout);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    act(() => result.current.start());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RESYNC_POLL_LIMIT_MS + 100);
    });
    expect(result.current.timedOut).toBe(true);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(onFinished).not.toHaveBeenCalled();
  });
});
