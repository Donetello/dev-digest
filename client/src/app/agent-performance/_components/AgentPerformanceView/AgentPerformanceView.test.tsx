import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { AgentPerf } from "@devdigest/shared";
import common from "../../../../../messages/en/common.json";
import messages from "../../../../../messages/en/agentPerformance.json";
import { NO_RUNS, perf, row, totals } from "@/test/performance-fixtures";
import { AgentPerformanceView } from "./AgentPerformanceView";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => "/agent-performance",
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const fetchMock = vi.fn();
beforeEach(() => {
  nav.search = "";
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const answer = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function renderView(client = newClient()) {
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ common, agentPerformance: messages }}>
        <AgentPerformanceView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
async function show(data: AgentPerf) {
  fetchMock.mockImplementation(() => answer(data));
  renderView();
  await screen.findByRole("table");
}
const tile = (name: string) => screen.getByRole("group", { name });

describe("AgentPerformanceView", () => {
  it("shows no number while loading", () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    renderView();
    expect(screen.getByRole("status", { name: "Loading agent performance" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Total runs" })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/\$0|\b0%/);
  });

  it("shows the reason and Retry after an error, and no number", async () => {
    fetchMock.mockImplementation(() => answer({ error: { code: "internal", message: "Internal error" } }, 500));
    renderView();
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.loadError);
    expect(document.body).not.toHaveTextContent(/\$0|\b0%/);
    fetchMock.mockImplementation(() => answer(perf()));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("does not pass old numbers for current ones when a refresh fails", async () => {
    const client = newClient();
    fetchMock.mockImplementation(() => answer(perf()));
    renderView(client);
    await screen.findByRole("table");
    cleanup();
    fetchMock.mockImplementation(() => answer({ error: { code: "internal", message: "Internal error" } }, 500));
    renderView(client);
    expect(await screen.findByRole("alert")).toHaveTextContent(messages.loadError);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("names the source of every part when they differ, and only then", async () => {
    const parts = (source: "billed" | "estimate") => [
      { key: "m1", label: "m1", cost_usd: 0.03, source: "billed" as const },
      { key: "m2", label: "m2", cost_usd: 0.01, source },
    ];
    await show(perf({ cost_by_model: parts("estimate") }));
    const legend = () => within(screen.getByRole("list", { name: "By model" })).getAllByRole("listitem").map((x) => x.textContent);
    expect(legend()).toEqual(["m1billed$0.0300", "m2estimate$0.0100"]);
    cleanup();
    await show(perf({ cost_by_model: parts("billed") }));
    expect(legend()).toEqual(["m1$0.0300", "m2$0.0100"]);
  });

  it("tells a workspace that never had a run from a period without runs", async () => {
    fetchMock.mockImplementation(() => answer(perf({ totals: NO_RUNS, most_active: null, latest_run_at: null })));
    renderView();
    expect(await screen.findByText("No agent runs yet")).toBeInTheDocument();
    cleanup();
    fetchMock.mockImplementation(() => answer(perf({ totals: NO_RUNS, most_active: null })));
    renderView();
    expect(await screen.findByText("No runs in this period")).toBeInTheDocument();
    expect(screen.getByText(/The latest run was on 2026-12-20/)).toBeInTheDocument();
  });

  it("shows the totals with the denominator, the runs without a cost and the source of the cost", async () => {
    await show(
      perf({
        totals: totals({
          runs: 6, failed: 2, total_cost_usd: 0.05, billed_cost_usd: 0.04, runs_with_cost: 4, runs_billed: 3,
          accepted: 6, dismissed: 3, accept_rate: 2 / 3, small_sample: true,
        }),
        previous_cost_usd: 0.08,
        most_active: { agent_id: "Security", agent_name: "Security", runs: 4, tied_with: 1 },
      }),
    );
    expect(tile("Total runs")).toHaveTextContent(/6.*2 failed/);
    expect(tile("Total cost")).toHaveTextContent(/\$0\.0500.*partly billed.*billed.*\$0\.0300 less than the period before.*2 runs without a cost/);
    expect(tile("Total cost")).toHaveTextContent("$0.0400 billed, $0.0100 estimated");
    expect(tile("Avg accept rate")).toHaveTextContent(/67%.*6 of 9 decided.*small sample/);
    expect(tile("Most-active agent")).toHaveTextContent(/Security.*4 runs.*tied with 1 other agent/);
    expect(screen.getByText(messages.cost.note)).toBeInTheDocument();
  });

  it("invents no growth against a period without data", async () => {
    await show(perf());
    expect(tile("Total cost")).not.toHaveTextContent(/period before/);
  });

  it("keeps the row of an agent without runs, without numbers, and an agent that is gone without View", async () => {
    await show(
      perf({ agents: [row("Security"), { ...NO_RUNS, key: "Idle", agent_id: "Idle", agent_name: "Idle" }, row("other:Gone", { agent_id: null, agent_name: "Gone" })] }),
    );
    const idle = screen.getByRole("row", { name: /Idle/ });
    expect(idle).toHaveTextContent("No runs in this period");
    expect(idle).not.toHaveTextContent(/\$|%/);
    const gone = screen.getByRole("row", { name: /Gone/ });
    expect(gone).toHaveTextContent("not in this workspace");
    expect(within(gone).queryByRole("link")).not.toBeInTheDocument();
  });

  it("View opens the Stats of the agent for the same period", async () => {
    nav.search = "period=custom&from=2026-12-01&to=2026-12-10";
    await show(perf());
    expect(screen.getByRole("link", { name: "View the stats of Security" })).toHaveAttribute(
      "href",
      "/agents/Security?tab=stats&period=custom&from=2026-12-01&to=2026-12-10",
    );
  });

  it("sorts and expands without a request; the only request is a GET", async () => {
    await show(perf({ agents: [row("Alpha", { runs: 1 }), row("Beta", { runs: 9, failed: 2, cancelled: 1, ci: 3 })] }));
    const order = () => screen.getAllByRole("rowheader").map((c) => c.textContent);
    fireEvent.click(screen.getByRole("button", { name: "Runs" }));
    expect(order()).toEqual(["Beta", "Alpha"]);
    expect(screen.getByRole("columnheader", { name: "Runs" })).toHaveAttribute("aria-sort", "descending");
    fireEvent.click(screen.getByRole("button", { name: "Runs" }));
    expect(order()).toEqual(["Alpha", "Beta"]);

    const beta = screen.getByRole("button", { name: "Beta" });
    fireEvent.click(beta);
    expect(beta).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("6 done · 2 failed · 1 cancelled")).toBeInTheDocument();
    expect(screen.getByText("6 local · 3 CI")).toBeInTheDocument();
    expect(screen.getByText("9 accepted · 3 dismissed · 8 undecided")).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toMatch(/\/agents\/performance\?from=/);
    expect(init?.method ?? "GET").toBe("GET");
  });

  it("keeps the chosen period in the address", async () => {
    await show(perf());
    fireEvent.click(screen.getByRole("button", { name: "1 day" }));
    expect(nav.replace).toHaveBeenCalledWith("/agent-performance?period=1d", { scroll: false });
  });
});
