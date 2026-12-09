/**
 * hooks/skills — a save resolves only after the screens showing the skill have
 * refetched, and agents (which show their skills) are refreshed too.
 * Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { queryKeys } from "./query-keys";
import { useCommunitySkills, useDeleteSkill, usePreviewSkillUrlImport, useSkills, useUpdateSkill } from "./skills";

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("skills hooks", () => {
  it("an update resolves only after the list refetched, so callers see the saved value", async () => {
    let enabled = true;
    let gate: Promise<void> = Promise.resolve();
    stubApi({
      "GET /skills": async () => {
        await gate;
        return [{ id: "s1", name: "rubric", enabled }];
      },
      "PATCH /skills/s1": (init) => {
        enabled = JSON.parse(String(init?.body)).enabled;
        return { id: "s1", name: "rubric", enabled };
      },
    });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => ({ list: useSkills(), update: useUpdateSkill() }), { wrapper });
    await waitFor(() => expect(result.current.list.data?.[0]?.enabled).toBe(true));

    let release!: () => void;
    gate = new Promise((r) => (release = r)); // hold the refetch
    let settled = false;
    // Hook test outside a component: act is needed to flush the mutation's state updates.
    await act(async () => {
      const saving = result.current.update.mutateAsync({ id: "s1", patch: { enabled: false } }).then(() => {
        settled = true;
      });
      await new Promise((r) => setTimeout(r, 20));
      expect(settled).toBe(false); // the PATCH is done, the list refetch is not
      release();
      await saving;
    });
    // React Query re-renders on its own timer, so read the cache, not the hook.
    expect(qc.getQueryData<{ enabled: boolean }[]>(queryKeys.skills())?.[0]?.enabled).toBe(false);
  });

  it("deleting a skill refreshes the agents that showed it", async () => {
    const calls = stubApi({
      "GET /agents": () => [{ id: "a1", name: "Reviewer" }],
      "DELETE /skills/s1": () => ({ ok: true }),
    });
    const { result } = renderHook(
      () => ({
        agents: useQuery({ queryKey: queryKeys.agents(), queryFn: () => api.get("/agents") }),
        del: useDeleteSkill(),
      }),
      { wrapper: setup().wrapper },
    );
    await waitFor(() => expect(result.current.agents.isSuccess).toBe(true));

    await act(() => result.current.del.mutateAsync("s1"));
    expect(calls.filter((c) => c === "GET /agents")).toHaveLength(2);
  });
});

describe("useCommunitySkills", () => {
  it("sends only non-empty filters as query params", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const { wrapper } = setup();
    const { result } = renderHook(
      () => useCommunitySkills({ q: "n+1", lang: null, tag: "performance" }, true),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const u = new URL(urls[0]!);
    expect(u.pathname + u.search).toBe("/skills/community?q=n%2B1&tag=performance");
  });

  it("omits the query string when no filter is set", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useCommunitySkills({ q: "", lang: null, tag: null }, true), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const u = new URL(urls[0]!);
    expect(u.pathname + u.search).toBe("/skills/community");
  });
});

describe("usePreviewSkillUrlImport", () => {
  it("posts the URL and marks its errors as shown in place (no global toast)", async () => {
    let body: unknown;
    const calls = stubApi({
      "POST /skills/import/url": (init) => {
        body = JSON.parse(String(init?.body));
        return { name: "x", description: "d", type: "custom", body: "# b", warnings: [], ignored_files: [] };
      },
    });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => usePreviewSkillUrlImport(), { wrapper });
    await act(() => result.current.mutateAsync({ url: "https://x.dev/s.md" }));
    expect(calls).toEqual(["POST /skills/import/url"]);
    expect(body).toEqual({ url: "https://x.dev/s.md" });
    expect(qc.getMutationCache().getAll()[0]!.meta).toEqual({ inlineError: true });
  });
});
