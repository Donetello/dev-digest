import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import { RecentRuns } from "./RecentRuns";

const summary = (i: number) => ({
  id: `m${i}`,
  pr_id: "p1",
  pr_number: 480 + i,
  ran_at: "2026-12-22T14:05:00.000Z",
  status: i === 0 ? "running" : "finished",
  agent_count: 3,
  total_duration_ms: i === 0 ? null : 41_000,
  total_cost_usd: i === 0 ? null : 0.0123,
  cost_complete: i !== 2,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(answer: () => Response) {
  vi.stubGlobal("fetch", vi.fn(async () => answer()));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
        <RecentRuns repoId="r1" shownId="m1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const trigger = screen.getByRole("button", { name: "Recent runs" });
  fireEvent.click(trigger);
  return trigger;
}

describe("RecentRuns (AC-78)", () => {
  it("lists 10 runs, marks the shown one and links the others", async () => {
    open(() => json(Array.from({ length: 12 }, (_, i) => summary(i))));
    const list = await screen.findByRole("list");
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(10);
    expect(links[0]).toHaveTextContent("#480 · ");
    expect(links[0]).toHaveTextContent("· 3 agents · running");
    expect(links[1]).toHaveTextContent("shown");
    expect(links[2]).toHaveTextContent("$0.0123 + unknown");
    expect(links[2]).not.toHaveTextContent("shown");
    expect(links[2]).toHaveAttribute("href", "/repos/r1/multi-agent/m2");
    fireEvent.click(links[2]!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes on Escape and returns the focus to its button", async () => {
    const trigger = open(() => json([]));
    expect(await screen.findByText("No multi-agent run yet")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("says when the runs could not be loaded and offers Retry", async () => {
    open(() => json({ error: { code: "x", message: "boom" } }, 500));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the runs.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
