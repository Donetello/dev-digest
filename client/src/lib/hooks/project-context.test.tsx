/**
 * hooks/project-context — an owner's attached set. Real QueryClient; only fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { queryKeys } from "./query-keys";
import { toastsMutationError } from "../mutation-errors";
import { useAttachedContext, useContextDocuments, useSetAttachedContext, type AttachedContext } from "./project-context";

type Route = (init?: RequestInit) => unknown | Promise<unknown>;

function stubApi(routes: Record<string, Route>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = `${init?.method ?? "GET"} ${u.pathname}`;
      calls.push(key);
      const route = routes[key];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      const out = await route(init);
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

const hold = () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
};
const fail = () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 422 });

const OWNER = { kind: "agent", id: "a1" } as const;
const set = (...paths: string[]): AttachedContext => ({
  attached: paths.map((path) => ({ path, state: "ok" as const, tokens: 10 })),
  tokens_total: paths.length * 10,
  inherited: [],
});
const paths = (qc: QueryClient) => qc.getQueryData<AttachedContext>(queryKeys.attachedContext("agent", "a1", "r1"))?.attached.map((a) => a.path);

function setup(onError = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    () => ({ read: useAttachedContext(OWNER, "r1"), save: useSetAttachedContext(OWNER, "r1", { onError }) }),
    { wrapper },
  );
  return { qc, view, onError };
}

afterEach(() => vi.unstubAllGlobals());

describe("useSetAttachedContext", () => {
  it("shows the new set at once, keeps the total, and refetches only after the last of two saves", async () => {
    const first = hold();
    let server = set("specs/a.md");
    const calls = stubApi({
      "GET /agents/a1/context": () => server,
      "PUT /agents/a1/context": async (init) => {
        const body = JSON.parse(String(init?.body)) as { repo_id: string; paths: string[] };
        if (body.paths.length === 2) await first.gate;
        server = set(...body.paths);
        return server;
      },
    });
    const { qc, view } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());

    act(() => view.result.current.save.mutate(["specs/a.md", "specs/b.md"]));
    await waitFor(() => expect(paths(qc)).toEqual(["specs/a.md", "specs/b.md"]));
    expect(qc.getQueryData<AttachedContext>(queryKeys.attachedContext("agent", "a1", "r1"))?.tokens_total).toBe(10);
    act(() => view.result.current.save.mutate(["specs/b.md"]));
    await waitFor(() => expect(paths(qc)).toEqual(["specs/b.md"]));
    expect(calls.filter((c) => c === "GET /agents/a1/context")).toHaveLength(1);

    first.release();
    await waitFor(() => expect(calls.filter((c) => c === "GET /agents/a1/context")).toHaveLength(2));
    expect(calls.filter((c) => c === "PUT /agents/a1/context")).toHaveLength(2);
    expect(paths(qc)).toEqual(["specs/b.md"]);
  });

  it("puts back the last saved set when a save fails, once per save, with no global toast", async () => {
    stubApi({
      "GET /agents/a1/context": () => set("specs/a.md"),
      "PUT /agents/a1/context": () => fail(),
    });
    const { qc, view, onError } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());

    act(() => view.result.current.save.mutate(["specs/a.md", "specs/b.md"]));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(paths(qc)).toEqual(["specs/a.md"]));
    expect(toastsMutationError(qc.getMutationCache().getAll()[0]?.meta)).toBe(false);
  });

  it("returns the last saved set also when two queued saves both fail", async () => {
    const gate = hold();
    stubApi({
      "GET /agents/a1/context": () => set("specs/a.md"),
      "PUT /agents/a1/context": async () => {
        await gate.gate;
        return fail();
      },
    });
    const { qc, view, onError } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());

    act(() => view.result.current.save.mutate(["specs/a.md", "specs/b.md"]));
    act(() => view.result.current.save.mutate(["specs/c.md"]));
    await waitFor(() => expect(paths(qc)).toEqual(["specs/c.md"]));
    gate.release();
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(paths(qc)).toEqual(["specs/a.md"]));
  });
});

describe("useContextDocuments", () => {
  it("asks again while the repository is not cloned", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const calls = stubApi({
        "GET /repos/r1/context": () => ({ status: "not_cloned", commit: null, documents: [], tokens_total: 0 }),
      });
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      renderHook(() => useContextDocuments("r1"), {
        wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
      });
      await waitFor(() => expect(calls).toHaveLength(1));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5100);
      });
      await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
    } finally {
      vi.useRealTimers();
    }
  });
});
