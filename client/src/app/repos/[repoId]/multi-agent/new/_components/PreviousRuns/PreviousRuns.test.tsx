import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import { PreviousRuns } from "./PreviousRuns";

const run = (id: string, over: Record<string, unknown>) => ({
  id,
  pr_id: "p1",
  pr_number: 482,
  ran_at: "2026-12-22T14:05:00",
  status: "finished",
  agent_count: 1,
  total_duration_ms: 28_400,
  total_cost_usd: 0.0041,
  cost_complete: true,
  ...over,
});
const BY_PR: Record<string, unknown[]> = {
  p1: [
    run("m2", { agent_count: 3, total_duration_ms: 41_000, total_cost_usd: 0.0123 }),
    run("m1", { ran_at: "2026-12-22T13:58:00", cost_complete: false }),
  ],
  p2: [run("other", { pr_id: "p2" })],
  p3: [run("m3", { status: "running", total_duration_ms: null, total_cost_usd: null })],
};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const prId = new URL(url).searchParams.get("pr_id") ?? "";
      return new Response(JSON.stringify(BY_PR[prId] ?? []), { headers: { "content-type": "application/json" } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (prId: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
        <PreviousRuns repoId="r1" prId={prId} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );

describe("PreviousRuns (AC-13)", () => {
  it("lists the runs of this PR newest first, each with a link to its results", async () => {
    show("p1");
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("22 Dec 2026, 14:05 · 3 agents · 41.0s · $0.0123");
    expect(rows[1]).toHaveTextContent("22 Dec 2026, 13:58 · 1 agent · 28.4s · $0.0041 + unknown");
    expect(within(rows[0]!).getByRole("link", { name: "View results" })).toHaveAttribute(
      "href",
      "/repos/r1/multi-agent/m2",
    );
  });

  it("says running instead of time and cost", async () => {
    show("p3");
    expect(await screen.findByRole("listitem")).toHaveTextContent("1 agent · running");
  });

  it("says when there is none", async () => {
    show("p9");
    expect(await screen.findByText("No multi-agent run yet")).toBeInTheDocument();
  });
});
