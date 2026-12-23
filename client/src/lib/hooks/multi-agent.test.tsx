/**
 * Multi-agent hooks against a stubbed fetch, with the real `Providers`, so "no toast" means no toast.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { Providers } from "../providers";

const m = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("../toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../toast")>();
  return { ...actual, notify: { ...actual.notify, error: m.error } };
});

import { useMultiAgentRun, useStartMultiAgentRun } from "./multi-agent";
import { useFindingAction } from "./reviews";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fail = (status: number, code: string) => json({ error: { code, message: `boom ${code}` } }, status);

let runResponses: Response[] = [];
let runCalls = 0;

function wrapper({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>;
}

beforeEach(() => {
  runResponses = [];
  runCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/multi-agent-runs/")) {
        runCalls += 1;
        return (runResponses.length > 1 ? runResponses.shift()! : runResponses[0]!).clone();
      }
      if (url.includes("/multi-agent-run")) return fail(500, "internal");
      if (url.includes("/findings/")) return fail(404, "not_found");
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const tick = async (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("useMultiAgentRun", () => {
  it("polls while the run is running and stops when it is finished", async () => {
    vi.useFakeTimers();
    runResponses = [json({ status: "running" }), json({ status: "finished" })];
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper });
    await tick(10);
    expect(result.current.data?.status).toBe("running");
    await tick(2500);
    expect(result.current.data?.status).toBe("finished");
    await tick(10_000);
    expect(runCalls).toBe(2);
  });

  it("a failed poll raises no toast and the next one recovers", async () => {
    vi.useFakeTimers();
    runResponses = [
      json({ status: "running", agent_count: 1 }),
      fail(500, "internal"),
      fail(500, "internal"),
      json({ status: "running", agent_count: 2 }),
    ];
    const { result } = renderHook(() => useMultiAgentRun("m1"), { wrapper });
    await tick(10);
    // one poll and its retry fail
    await tick(3600);
    expect(result.current.isRefetchError).toBe(true);
    expect(result.current.data?.agent_count).toBe(1);
    await tick(2600);
    expect(result.current.data?.agent_count).toBe(2);
    expect(m.error).not.toHaveBeenCalled();
  });
});

describe("useStartMultiAgentRun", () => {
  it("a rejected start raises no toast", async () => {
    const { result } = renderHook(() => useStartMultiAgentRun(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ prId: "p1", agentIds: ["a1"] }).catch(() => undefined);
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(m.error).not.toHaveBeenCalled();
  });
});

describe("useFindingAction", () => {
  it("with goneText a 404 is toasted with that text", async () => {
    const { result } = renderHook(() => useFindingAction({ goneText: "It is gone." }), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ findingId: "f1", action: "accept" }).catch(() => undefined);
    });
    expect(m.error.mock.calls).toEqual([["It is gone."]]);
  });

  it("without options the server's message is toasted", async () => {
    const { result } = renderHook(() => useFindingAction(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ findingId: "f1", action: "accept" }).catch(() => undefined);
    });
    expect(m.error.mock.calls).toEqual([["boom not_found"]]);
  });
});
