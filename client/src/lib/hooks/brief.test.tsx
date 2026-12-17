/**
 * hooks/brief — poll intervals (EC-23), the cache after the POST, the follow-up of the other cards (AC-21, AC-22),
 * GET only on mount (NFR-1). Real QueryClient; only fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBriefState } from "@devdigest/shared";
import { queryKeys } from "./query-keys";
import {
  BRIEF_BUSY_POLL_MS,
  BRIEF_IDLE_POLL_MS,
  briefPollMs,
  useBriefFollowUp,
  useGenerateBrief,
  usePrBrief,
} from "./brief";

const state = (over: Partial<PrBriefState> = {}): PrBriefState => ({
  generating: false,
  last_failure: null,
  outdated_reasons: [],
  brief: null,
  ...over,
});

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
      const out = await route(init);
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

const GET = "GET /pulls/p1/brief";
const POST = "POST /pulls/p1/brief";
const KEY = queryKeys.prBrief("p1");

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const view = renderHook(
    () => {
      const read = usePrBrief("p1");
      useBriefFollowUp("p1", read.data);
      return { read, start: useGenerateBrief("p1") };
    },
    { wrapper },
  );
  return { qc, view };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("briefPollMs", () => {
  it("polls every 3 s while generating and every 5 s otherwise", () => {
    expect(BRIEF_BUSY_POLL_MS).toBe(3000);
    expect(BRIEF_IDLE_POLL_MS).toBe(5000);
    expect(briefPollMs(state({ generating: true }))).toBe(3000);
    expect(briefPollMs(state())).toBe(5000);
    expect(briefPollMs(undefined)).toBe(5000);
  });
});

describe("usePrBrief", () => {
  it("only reads on mount: GET, never POST (NFR-1)", async () => {
    const calls = stubApi({ [GET]: () => state() });
    const { view } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());
    expect(calls).toEqual([GET]);
  });

  it("an idle page sees a generation started elsewhere, and its end", async () => {
    let current = state();
    const calls = stubApi({ [GET]: () => current });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { view } = setup();
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(false));

    current = state({ generating: true });
    await act(() => vi.advanceTimersByTimeAsync(BRIEF_IDLE_POLL_MS + 100));
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(true));

    current = state();
    const before = calls.length;
    await act(() => vi.advanceTimersByTimeAsync(BRIEF_BUSY_POLL_MS + 100));
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(false));
    expect(calls.length).toBeGreaterThan(before);
  });
});

describe("useGenerateBrief", () => {
  it("writes generating: true at once after the POST, also when an older GET answers later with false", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    stubApi({
      [GET]: async () => {
        if (first) {
          first = false;
          return state();
        }
        await gate;
        return state({ generating: false });
      },
      [POST]: () => ({ status: "generating" }),
    });
    const { qc, view } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());

    const inFlight = qc.refetchQueries({ queryKey: KEY });
    await act(async () => {
      await view.result.current.start.mutateAsync();
    });
    expect(qc.getQueryData<PrBriefState>(KEY)?.generating).toBe(true);

    release();
    await act(async () => {
      await inFlight.catch(() => undefined);
    });
    expect(qc.getQueryData<PrBriefState>(KEY)?.generating).toBe(true);
  });

  it("a failed POST changes nothing", async () => {
    stubApi({
      [GET]: () => state(),
      [POST]: () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 429 }),
    });
    const { qc, view } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());
    await act(async () => {
      await view.result.current.start.mutateAsync().catch(() => undefined);
    });
    expect(qc.getQueryData<PrBriefState>(KEY)?.generating).toBe(false);
  });
});

describe("useBriefFollowUp (AC-21, AC-22)", () => {
  it("invalidates the Intent, PR detail, Smart Diff and Blast queries once when the generation ends", async () => {
    stubApi({ [GET]: () => state({ generating: true }) });
    const { qc, view } = setup();
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(true));
    const spy = vi.spyOn(qc, "invalidateQueries");

    act(() => qc.setQueryData<PrBriefState>(KEY, state({ generating: false })));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(4));
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toEqual(
      [queryKeys.prIntent("p1"), queryKeys.pull("p1"), queryKeys.prSmartDiff("p1"), queryKeys.prBlast("p1")].map((k) =>
        JSON.stringify(k),
      ),
    );

    act(() => qc.setQueryData<PrBriefState>(KEY, state({ generating: false })));
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("does nothing for the first state it sees", async () => {
    stubApi({ [GET]: () => state() });
    const { qc, view } = setup();
    const spy = vi.spyOn(qc, "invalidateQueries");
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());
    expect(spy).not.toHaveBeenCalled();
  });
});
