import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

// Mock the trace hooks so the drawer renders without a query client / SSE.
const TRACE: RunTrace = {
  config: { agent: "Security", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, cost_usd: 0.06, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: {
    system: "You are a reviewer.",
    skills: "### skill",
    memory: null,
    specs: null,
    pr_description: "Adds a token-bucket limiter.",
    user: "Review PR #482",
  },
  tool_calls: [{ tool: "review_file", args: "src/config.ts", meta: "single-pass", ms: 1200 }],
  raw_output: '{"verdict":"request_changes"}',
  memory_pulled: [{ pr: 471, text: "rate-limit public endpoints" }],
  specs_read: [],
  log: [
    { t: "00.10", kind: "info", msg: "Starting review with agent Security" },
    { t: "00.90", kind: "result", msg: "Citation grounding: 2/2 passed" },
  ],
};

// Swappable per test (e.g. a trace persisted before `cost_usd` existed).
let traceData: RunTrace = TRACE;

vi.mock("../../../../../../../lib/hooks/trace", () => ({
  useRunTrace: () => ({ data: traceData, isLoading: false }),
}));
// `liveRunning` mirrors the SSE stream state; `cancelMutate` records Stop-run clicks.
let liveRunning = false;
const { cancelMutate } = vi.hoisted(() => ({ cancelMutate: vi.fn() }));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useRunEvents: () => ({ events: [], running: liveRunning }),
  useCancelRun: () => ({ mutate: cancelMutate, isPending: false }),
}));

import { RunTraceDrawer } from "./RunTraceDrawer";

afterEach(() => {
  cleanup();
  traceData = TRACE;
  liveRunning = false;
  cancelMutate.mockClear();
});

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <div data-theme="dark">{ui}</div>
    </NextIntlClientProvider>,
  );
}

describe("A5 Run Trace drawer (smoke)", () => {
  it("renders the trace tabs and stats", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByText("2/2 passed")).toBeInTheDocument();
    expect(screen.getByText("Tool calls")).toBeInTheDocument();
  });

  it("shows the COST stat between TOKENS and FINDINGS", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    // design order: DURATION · TOKENS · COST · FINDINGS (positions in the rendered text)
    const text = document.body.textContent ?? "";
    const pos = ["DURATION", "TOKENS", "COST", "FINDINGS"].map((l) => text.indexOf(l));
    expect(pos.every((p) => p >= 0)).toBe(true);
    expect(pos).toEqual([...pos].sort((a, b) => a - b));
    expect(screen.getByText("$0.06")).toBeInTheDocument();
  });

  it("a trace persisted without cost_usd shows an em-dash, not a crash", () => {
    const { cost_usd: _omit, ...statsWithoutCost } = TRACE.stats;
    traceData = { ...TRACE, stats: statsWithoutCost };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("COST")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("titles the drawer with agent + PR and subtitles it with the run time and state", () => {
    renderWithIntl(
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} ranAt="2026-06-13T20:52:51.000Z" onClose={() => {}} />,
    );
    expect(screen.getByText("Agent run · Security · PR #482")).toBeInTheDocument();
    const when = new Date("2026-06-13T20:52:51.000Z").toLocaleString();
    expect(screen.getByText(`${when} · completed`)).toBeInTheDocument();
  });

  it("opens Prompt assembly by default and shows the PR description block", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("System")).toBeInTheDocument();
    expect(screen.getByText("PR description (dynamic)")).toBeInTheDocument();
  });

  it("shows the PR intent block only when the prompt assembly carries one", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.queryByText("PR intent (dynamic)")).not.toBeInTheDocument();
    cleanup();
    traceData = { ...TRACE, prompt_assembly: { ...TRACE.prompt_assembly, intent: "## PR intent\nAdd a limiter." } };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("PR intent (dynamic)")).toBeInTheDocument();
  });

  it("a live run opens on the log tab and offers Stop run, which cancels the run", () => {
    liveRunning = true;
    renderWithIntl(
      <RunTraceDrawer runId="r1" agentName="Security" prNumber={482} ranAt="2026-06-13T20:52:51.000Z" running onClose={() => {}} />,
    );
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
    expect(screen.getByText(/· running$/)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Stop run"));
    expect(cancelMutate).toHaveBeenCalledWith("r1");
  });

  it("a finished run has no Stop run button", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.queryByText("Stop run")).not.toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});
