/**
 * hooks/agents — an agent's skill links. Saving shows the new list at once,
 * rolls it back if the server refuses, and refreshes the counts on both sides.
 * Real QueryClient; only fetch (the network boundary) is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentSkillLink } from "@devdigest/shared";
import { queryKeys } from "./query-keys";
import { useAgents, useAgentSkills, useSetAgentSkills } from "./agents";
import { useSkills } from "./skills";

type Route = (init?: RequestInit) => unknown | Promise<unknown>;

/** A route may return a Response itself to answer with an error status. */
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

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, wrapper };
}

const asLinks = (ids: string[], enabled = true): AgentSkillLink[] =>
  ids.map((skill_id, order) => ({ agent_id: "a1", skill_id, order, enabled }));
const asInput = (ids: string[]) => ids.map((skill_id) => ({ skill_id, enabled: true }));
const order = (qc: QueryClient) =>
  qc.getQueryData<AgentSkillLink[]>(queryKeys.agentSkills("a1"))?.map((l) => l.skill_id);
const hold = () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("agent skill link hooks", () => {
  it("shows the new order at once and puts the old one back when the save fails", async () => {
    const post = hold();
    const refetch = { gate: Promise.resolve() as Promise<void> };
    stubApi({
      "GET /agents/a1/skills": async () => {
        await refetch.gate;
        return asLinks(["s1", "s2"]);
      },
      "POST /agents/a1/skills": async () => {
        await post.gate;
        return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
      },
    });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => ({ links: useAgentSkills("a1"), save: useSetAgentSkills() }), { wrapper });
    await waitFor(() => expect(result.current.links.data).toHaveLength(2));

    const after = hold();
    refetch.gate = after.gate; // keep the refetch after the failure waiting
    // Hook test outside a component: act flushes the mutation's state updates.
    await act(async () => {
      result.current.save.mutate({ agentId: "a1", links: asInput(["s2", "s1"]) });
      await waitFor(() => expect(order(qc)).toEqual(["s2", "s1"]));
      post.release();
      // The refetch after the failure is still held, so only the rollback can restore it.
      await waitFor(() => expect(order(qc)).toEqual(["s1", "s2"]));
      after.release();
      await waitFor(() => expect(result.current.save.isError).toBe(true));
    });
  });

  it("a second save built from the shown list wins, with no flash of the first order", async () => {
    let saved = asLinks(["s1", "s2", "s3"]);
    const bodies: string[][] = [];
    const first = hold();
    const second = hold();
    const gates = [first.gate, second.gate];
    stubApi({
      "GET /agents/a1/skills": () => saved,
      "POST /agents/a1/skills": async (init) => {
        const ids = (JSON.parse(String(init?.body)).links as { skill_id: string }[]).map((l) => l.skill_id);
        bodies.push(ids);
        await gates[bodies.length - 1];
        saved = asLinks(ids);
        return saved;
      },
      "GET /agents": () => [],
      "GET /skills": () => [],
    });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => ({ links: useAgentSkills("a1"), save: useSetAgentSkills() }), { wrapper });
    await waitFor(() => expect(result.current.links.data).toHaveLength(3));

    await act(async () => {
      result.current.save.mutate({ agentId: "a1", links: asInput(["s2", "s1", "s3"]) });
      await waitFor(() => expect(order(qc)).toEqual(["s2", "s1", "s3"]));
      // The tab builds the next save from what it shows (the optimistic list).
      const shown = order(qc)!;
      result.current.save.mutate({ agentId: "a1", links: asInput([shown[0]!, shown[2]!, shown[1]!]) });
      await waitFor(() => expect(order(qc)).toEqual(["s2", "s3", "s1"]));
      await new Promise((r) => setTimeout(r, 30));
      expect(bodies).toHaveLength(1); // saves go one at a time, so the server applies them in order
      first.release();
      await waitFor(() => expect(bodies).toHaveLength(2));
      expect(order(qc)).toEqual(["s2", "s3", "s1"]); // the first save's refetch did not overwrite it
      second.release();
      await waitFor(() => expect(result.current.save.isPending).toBe(false));
    });
    expect(bodies[1]).toEqual(["s2", "s3", "s1"]);
    await waitFor(() => expect(order(qc)).toEqual(["s2", "s3", "s1"]));
  });

  it("a failed save with a newer one queued keeps the newer list and still reports the failure", async () => {
    let saved = asLinks(["s1", "s2", "s3"]);
    const bodies: string[][] = [];
    const first = hold();
    stubApi({
      "GET /agents/a1/skills": () => saved,
      "POST /agents/a1/skills": async (init) => {
        const ids = (JSON.parse(String(init?.body)).links as { skill_id: string }[]).map((l) => l.skill_id);
        bodies.push(ids);
        if (bodies.length === 1) {
          await first.gate;
          return new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
        }
        saved = asLinks(ids);
        return saved;
      },
      "GET /agents": () => [],
      "GET /skills": () => [],
    });
    const onError = vi.fn();
    const { qc, wrapper } = setup();
    const { result } = renderHook(
      () => ({ links: useAgentSkills("a1"), save: useSetAgentSkills({ onError }) }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.links.data).toHaveLength(3));

    await act(async () => {
      result.current.save.mutate({ agentId: "a1", links: asInput(["s2", "s1", "s3"]) });
      result.current.save.mutate({ agentId: "a1", links: asInput(["s2", "s3", "s1"]) });
      await waitFor(() => expect(order(qc)).toEqual(["s2", "s3", "s1"]));
      first.release();
      await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
      expect(order(qc)).toEqual(["s2", "s3", "s1"]); // not rolled back under the queued save
      await waitFor(() => expect(result.current.save.isPending).toBe(false));
    });
    expect(bodies[1]).toEqual(["s2", "s3", "s1"]);
    await waitFor(() => expect(order(qc)).toEqual(["s2", "s3", "s1"]));
  });

  it("after a save the agents list and the skills list are fetched again", async () => {
    const calls = stubApi({
      "GET /agents/a1/skills": () => asLinks(["s1"]),
      "POST /agents/a1/skills": () => asLinks(["s1"]),
      "GET /agents": () => [],
      "GET /skills": () => [],
    });
    const { wrapper } = setup();
    const { result } = renderHook(
      // The agents list and the skills sidebar are the screens showing the counts.
      () => ({ links: useAgentSkills("a1"), save: useSetAgentSkills(), agents: useAgents(), skills: useSkills() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.links.data).toHaveLength(1));
    await waitFor(() => expect(calls.filter((c) => c === "GET /agents")).toHaveLength(1));

    await act(async () => {
      await result.current.save.mutateAsync({ agentId: "a1", links: asInput(["s1"]) });
    });
    await waitFor(() => expect(calls.filter((c) => c === "GET /agents")).toHaveLength(2));
    await waitFor(() => expect(calls.filter((c) => c === "GET /skills")).toHaveLength(2));
  });
});
