/**
 * hooks/onboarding-tour — poll intervals (A-17), a generation started elsewhere, the cache after the POST.
 * Real QueryClient; only fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { OnboardingTourState } from "@devdigest/shared";
import { queryKeys } from "./query-keys";
import { TOUR_BUSY_POLL_MS, TOUR_IDLE_POLL_MS, tourPollMs, useGenerateTour, useOnboardingTour } from "./onboarding-tour";

const state = (over: Partial<OnboardingTourState> = {}): OnboardingTourState => ({
  repo_state: "ready",
  generating: false,
  outdated: false,
  last_failure: null,
  last_generation: null,
  tour: null,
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

const GET = "GET /repos/r1/onboarding-tour";
const POST = "POST /repos/r1/onboarding-tour";
const KEY = queryKeys.onboardingTour("r1");

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  const view = renderHook(() => ({ read: useOnboardingTour("r1"), start: useGenerateTour("r1") }), { wrapper });
  return { qc, view };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("tourPollMs (A-17)", () => {
  it("polls every 3 s while generating or cloning and every 5 s otherwise", () => {
    expect(TOUR_BUSY_POLL_MS).toBe(3000);
    expect(TOUR_IDLE_POLL_MS).toBe(5000);
    expect(tourPollMs(state({ generating: true }))).toBe(3000);
    expect(tourPollMs(state({ repo_state: "cloning" }))).toBe(3000);
    expect(tourPollMs(state())).toBe(5000);
    expect(tourPollMs(state({ repo_state: "clone_failed" }))).toBe(5000);
    expect(tourPollMs(undefined)).toBe(5000);
  });
});

describe("useOnboardingTour", () => {
  it("an idle page sees a generation started elsewhere, and its end", async () => {
    let current = state();
    const calls = stubApi({ [GET]: () => current });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { view } = setup();
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(false));

    current = state({ generating: true });
    await act(() => vi.advanceTimersByTimeAsync(TOUR_IDLE_POLL_MS + 100));
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(true));

    // Now busy: the next look comes after 3 s, not 5.
    current = state();
    const before = calls.length;
    await act(() => vi.advanceTimersByTimeAsync(TOUR_BUSY_POLL_MS + 100));
    await waitFor(() => expect(view.result.current.read.data?.generating).toBe(false));
    expect(calls.length).toBeGreaterThan(before);
  });
});

describe("useGenerateTour", () => {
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

    // A GET is in flight (held) when the POST ends.
    const inFlight = qc.refetchQueries({ queryKey: KEY });
    await act(async () => {
      await view.result.current.start.mutateAsync();
    });
    expect(qc.getQueryData<OnboardingTourState>(KEY)?.generating).toBe(true);

    release();
    await act(async () => {
      await inFlight.catch(() => undefined);
    });
    expect(qc.getQueryData<OnboardingTourState>(KEY)?.generating).toBe(true);
  });

  it("a failed POST changes nothing", async () => {
    stubApi({
      [GET]: () => state(),
      [POST]: () => new Response(JSON.stringify({ error: { message: "nope" } }), { status: 409 }),
    });
    const { qc, view } = setup();
    await waitFor(() => expect(view.result.current.read.data).toBeDefined());
    await act(async () => {
      await view.result.current.start.mutateAsync().catch(() => undefined);
    });
    expect(qc.getQueryData<OnboardingTourState>(KEY)?.generating).toBe(false);
  });
});
