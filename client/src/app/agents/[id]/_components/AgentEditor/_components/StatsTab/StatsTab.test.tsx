import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { AgentStats } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/agentPerformance.json";
import { NO_RUNS, stats, totals } from "@/test/performance-fixtures";
import { StatsTab } from "./StatsTab";

const nav = vi.hoisted(() => ({ search: "tab=stats", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/agents/a1",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function show(body: AgentStats | object, status = 200) {
  fetchMock.mockImplementation(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ agentPerformance: messages }}>
        <StatsTab agentId="a1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const tile = (name: string) => screen.findByRole("group", { name });

describe("StatsTab", () => {
  it("shows the totals of the period", async () => {
    show(stats({ totals: totals({ runs: 7, ci: 3, runs_with_cost: 5, runs_billed: 0, billed_cost_usd: 0 }) }));
    expect(await tile("Runs")).toHaveTextContent(/7.*3 from CI/);
    expect(await tile("Avg cost / run")).toHaveTextContent(/\$0\.0100.*estimate.*\$0\.0400 in total.*2 runs without a cost/);
    expect(await tile("Avg duration")).toHaveTextContent("6.2s");
    expect(await tile("Accept rate")).toHaveTextContent(/75%.*9 of 12 decided.*20 findings/);
    expect(screen.getByText(messages.stats.ciFindings)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toMatch(/\/agents\/a1\/stats\?from=/);
  });

  it("links a run to its trace and a CI run to its job, and shows unknown values as a dash", async () => {
    const [first] = stats().history;
    show(
      stats({
        totals: totals({ runs: 25 }),
        history: [
          first!,
          { ...first!, id: "run2", source: "ci", status: "failed", github_url: "https://github.com/x", cost_usd: null, cost_source: null, repo_id: null },
        ],
      }),
    );
    expect(await screen.findByRole("link", { name: "View trace" })).toHaveAttribute("href", "/repos/r1/pulls/7?tab=findings&trace=run1");
    expect(screen.getByRole("link", { name: "CI job" })).toHaveAttribute("href", "https://github.com/x");
    expect(screen.getByRole("row", { name: /failed/ })).toHaveTextContent("—");
    expect(screen.getByText("The latest 2 of 25 runs")).toBeInTheDocument();
  });

  it("tells an agent that never ran from a period without its runs", async () => {
    show(stats({ totals: NO_RUNS, latest_run_at: null }));
    expect(await screen.findByText("This agent has not run yet")).toBeInTheDocument();
    cleanup();
    show(stats({ totals: NO_RUNS }));
    expect(await screen.findByText("No runs in this period")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Runs" })).not.toBeInTheDocument();
  });

  it("shows an error instead of numbers", async () => {
    show({ error: { code: "internal", message: "Internal error" } }, 500);
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.stats.loadError);
    expect(document.body).not.toHaveTextContent(/\$0|\b0%/);
  });

  it("keeps the tab when the period changes", async () => {
    show(stats());
    fireEvent.click(await screen.findByRole("button", { name: "1 day" }));
    expect(nav.replace).toHaveBeenCalledWith("/agents/a1?tab=stats&period=1d", { scroll: false });
  });
});
