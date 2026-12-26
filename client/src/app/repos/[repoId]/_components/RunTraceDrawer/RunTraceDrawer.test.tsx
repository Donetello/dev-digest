import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { RunTrace } from "@devdigest/shared";
import messages from "../../../../../../messages/en/runs.json"; // apps/web/messages/en/runs.json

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

vi.mock("@/lib/hooks/trace",() => ({
  useRunTrace: () => ({ data: traceData, isLoading: false }),
}));
// `liveRunning` mirrors the SSE stream state; `cancelMutate` records Stop-run clicks.
let liveRunning = false;
const { cancelMutate } = vi.hoisted(() => ({ cancelMutate: vi.fn() }));
vi.mock("@/lib/hooks/reviews",() => ({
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

  describe("project context block", () => {
    const SPECS = "## Project context\n\n### specs/security-baseline.md\nfirst\n\n### docs/architecture.md\nthe very last line";
    const withDocs = (project_context?: { path: string; tokens: number }[]): RunTrace => ({
      ...TRACE,
      prompt_assembly: { ...TRACE.prompt_assembly, specs: SPECS },
      specs_read: ["specs/security-baseline.md", "docs/architecture.md"],
      ...(project_context ? { project_context } : {}),
    });
    const DOCS = [
      { path: "specs/security-baseline.md", tokens: 180 },
      { path: "docs/architecture.md", tokens: 1200 },
    ];
    const LABEL = "Project context — attached specs (untrusted)";
    const toggle = () => screen.getByRole("button", { name: `expand ${LABEL}` });
    const open = () => renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);

    it("lists the documents in order above the text only while the block is open", () => {
      traceData = withDocs(DOCS);
      open();
      expect(screen.getByText(LABEL)).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Documents in this block" })).toBeNull();
      fireEvent.click(toggle());
      const list = screen.getByRole("list", { name: "Documents in this block" });
      const rows = within(list).getAllByRole("listitem");
      expect(rows.map((r) => r.textContent)).toEqual([
        "specs/security-baseline.md≈180 tokens",
        "docs/architecture.md≈1200 tokens",
      ]);
      const pre = screen.getByText(/the very last line/);
      expect(list.compareDocumentPosition(pre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getByRole("button", { name: `collapse ${LABEL}` })).toHaveAttribute("aria-expanded", "true");
    });

    it("one press toggles once, and the header stays clickable", () => {
      traceData = withDocs(DOCS);
      open();
      expect(toggle()).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(toggle());
      expect(screen.getByText(/the very last line/)).toBeInTheDocument();
      fireEvent.click(screen.getByText(LABEL));
      expect(screen.queryByText(/the very last line/)).toBeNull();
    });

    it("copy and fullscreen carry only the text of the block", () => {
      const writeText = vi.fn();
      Object.assign(navigator, { clipboard: { writeText } });
      traceData = withDocs(DOCS);
      open();
      const block = screen.getByText(LABEL).closest("div")!.parentElement!;
      fireEvent.click(within(block).getByRole("button", { name: "Copy" }));
      expect(writeText).toHaveBeenCalledWith(SPECS);
      fireEvent.click(within(block).getByRole("button", { name: "Open fullscreen" }));
      const dialog = screen.getAllByRole("dialog").at(-1)!; // the modal opens over the drawer
      expect(dialog).toHaveTextContent("the very last line");
      expect(dialog).not.toHaveTextContent("≈180 tokens");
    });

    it("a trace with the block but no list data shows the block without a list", () => {
      traceData = withDocs();
      open();
      fireEvent.click(toggle());
      expect(screen.getByText(/the very last line/)).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Documents in this block" })).toBeNull();
    });

    it("an old trace has no block and says none", () => {
      open();
      expect(screen.queryByText(LABEL)).toBeNull();
      expect(screen.getByText("none")).toBeInTheDocument();
    });
  });

  it("AC-52: shows tokens, cost, the grounding count and the dropped finding in the log", () => {
    const dropped = 'Dropped finding "Unchecked redirect": file \'src/redirect.ts\' not present in diff';
    traceData = {
      ...TRACE,
      stats: { ...TRACE.stats, grounding: "2/3 passed" },
      log: [...TRACE.log, { t: "00.95", kind: "info", msg: dropped }],
    };
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    expect(screen.getByText("12k→1.5k")).toBeInTheDocument();
    expect(screen.getByText("$0.06")).toBeInTheDocument();
    expect(screen.getByText("2/3 passed")).toBeInTheDocument();
    fireEvent.click(screen.getByText("log"));
    expect(screen.getByText(dropped)).toBeInTheDocument();
  });

  it("switches to the live log tab", () => {
    renderWithIntl(<RunTraceDrawer runId="r1" agentName="Security" prNumber={482} onClose={() => {}} />);
    fireEvent.click(screen.getByText("log"));
    // LiveLogStream renders its filter input
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
  });
});
