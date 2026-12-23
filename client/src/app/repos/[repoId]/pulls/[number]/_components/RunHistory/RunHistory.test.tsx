/**
 * RunHistory — the badge must reflect the review OUTCOME, not the run lifecycle.
 * Regression guard for the "green ✓ done on a run that found 5 blockers" bug:
 * a settled run is colored/labelled by its denormalized blocker/finding counts,
 * and shows the review score ring.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, RunSummary } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { RunHistory } from "./RunHistory";

afterEach(cleanup);

function run(o: Partial<RunSummary>): RunSummary {
  return {
    run_id: "run-1",
    agent_id: "a1",
    agent_name: "Security Reviewer",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    status: "done",
    error: null,
    duration_ms: 1000,
    tokens_in: 100,
    tokens_out: 50,
    findings_count: 0,
    grounding: "0/0 passed",
    ran_at: "2026-06-11T18:44:34.000Z",
    score: null,
    blockers: null,
    cost_usd: null,
    multi_agent_run_id: null,
    ...o,
  };
}

function renderRuns(runs: RunSummary[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <RunHistory repoId="r1" runs={runs} onOpenTrace={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe("RunHistory — link to the multi-agent run (AC-79)", () => {
  it("only a run with a parent has the link, whatever its status", () => {
    renderRuns([
      run({ run_id: "a", status: "failed", multi_agent_run_id: "m1" }),
      run({ run_id: "b", status: "done" }),
    ]);
    const links = screen.getAllByRole("link", { name: "View multi-agent run" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/repos/r1/multi-agent/m1");
  });

  it("a press on the link does not open the trace", () => {
    const onOpenTrace = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <RunHistory repoId="r1" runs={[run({ multi_agent_run_id: "m1" })]} onOpenTrace={onOpenTrace} />
      </NextIntlClientProvider>,
    );
    const link = screen.getByRole("link", { name: "View multi-agent run" });
    // jsdom cannot navigate; only what else the press does matters here.
    link.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(link);
    expect(onOpenTrace).not.toHaveBeenCalled();
  });
});

describe("RunHistory — outcome badge", () => {
  it("a done run WITH blockers reads 'rejected' (never green 'done') + shows the score ring", () => {
    renderRuns([run({ status: "done", findings_count: 5, blockers: 5, score: 0 })]);
    expect(screen.getByText("rejected")).toBeInTheDocument();
    expect(screen.queryByText("done")).not.toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument(); // CircularScore renders the number
    expect(screen.getByText(/5 blockers/)).toBeInTheDocument();
  });

  it("a clean done run reads 'approved'", () => {
    renderRuns([run({ status: "done", findings_count: 0, blockers: 0, score: 95 })]);
    expect(screen.getByText("approved")).toBeInTheDocument();
    expect(screen.getByText("95")).toBeInTheDocument();
  });

  it("a done run with non-blocking findings reads 'reviewed'", () => {
    renderRuns([run({ status: "done", findings_count: 3, blockers: 0, score: 72 })]);
    expect(screen.getByText("reviewed")).toBeInTheDocument();
    expect(screen.queryByText(/blockers/)).not.toBeInTheDocument();
  });

  it("a failed run reads 'error'", () => {
    renderRuns([run({ status: "failed", error: "boom", score: null, blockers: null })]);
    expect(screen.getByText("error")).toBeInTheDocument();
  });

  it("a running run reads 'running'", () => {
    renderRuns([run({ status: "running", score: null, blockers: null })]);
    expect(screen.getByText("running")).toBeInTheDocument();
  });
});

const finding = (id: string, severity: FindingRecord["severity"], o: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  severity,
  category: "security",
  title: `Finding ${id}`,
  file: "src/config.ts",
  start_line: 12,
  end_line: 12,
  rationale: "A **live** key.",
  suggestion: null,
  confidence: 0.97,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "rv-1",
  accepted_at: null,
  dismissed_at: null,
  ...o,
});

describe("RunHistory — row interaction & findings (design TimelineRun)", () => {
  const FINDINGS = [finding("c1", "CRITICAL"), finding("c2", "CRITICAL"), finding("w1", "WARNING", { category: "perf" })];
  const renderWith = (props: Partial<React.ComponentProps<typeof RunHistory>> = {}) =>
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <RunHistory
          repoId="r1"
          runs={[run({ status: "done", findings_count: 3, blockers: 2, score: 38 })]}
          onOpenTrace={() => {}}
          findingsByRun={new Map([["run-1", FINDINGS]])}
          {...props}
        />
      </NextIntlClientProvider>,
    );

  it("clicking the row opens the run's trace", () => {
    const onOpenTrace = vi.fn();
    renderWith({ onOpenTrace });
    fireEvent.click(screen.getByText("rejected"));
    expect(onOpenTrace).toHaveBeenCalledWith("run-1");
  });

  it("clicking the agent name jumps to the review instead of opening the trace", () => {
    const onOpenTrace = vi.fn();
    const onGoToReview = vi.fn();
    renderWith({ onOpenTrace, onGoToReview });
    fireEvent.click(screen.getByText("Security Reviewer"));
    expect(onGoToReview).toHaveBeenCalledWith("run-1");
    expect(onOpenTrace).not.toHaveBeenCalled();
  });

  it("shows per-severity counts and blockers instead of 'N findings'", () => {
    renderWith();
    expect(screen.getByTestId("run-sev-CRITICAL")).toHaveTextContent("2");
    expect(screen.getByTestId("run-sev-WARNING")).toHaveTextContent("1");
    expect(screen.queryByTestId("run-sev-SUGGESTION")).not.toBeInTheDocument();
    expect(screen.getByText(/2 blockers/)).toBeInTheDocument();
    expect(screen.queryByText(/3 finding/)).not.toBeInTheDocument();
  });

  it("hovering the counts lists the run's findings", () => {
    renderWith();
    fireEvent.mouseEnter(screen.getByTestId("run-sev-CRITICAL"));
    expect(screen.getByText("3 findings")).toBeInTheDocument();
    expect(screen.getByText("Finding c1")).toBeInTheDocument();
    expect(screen.getByText("perf")).toBeInTheDocument();
    expect(screen.getAllByText("src/config.ts:12")).toHaveLength(3);
    expect(screen.getAllByText("97% conf")).toHaveLength(3);
  });

  it("falls back to the finding count when the run's findings are not loaded", () => {
    renderWith({ findingsByRun: new Map() });
    expect(screen.getByText(/3 finding/)).toBeInTheDocument();
  });
});

describe("RunHistory — cost under the run time", () => {
  it("a done run shows tokens · cost with 4 decimals", () => {
    renderRuns([run({ status: "done", tokens_in: 9119, cost_usd: 0.0013 })]);
    expect(screen.getByText("9,119 tok · $0.0013")).toBeInTheDocument();
  });

  it("a done run with unknown cost shows an em-dash for the cost part", () => {
    renderRuns([run({ status: "done", tokens_in: 100, cost_usd: null })]);
    expect(screen.getByText("100 tok · —")).toBeInTheDocument();
  });

  it("failed and running runs show no cost line", () => {
    renderRuns([
      run({ run_id: "r-f", status: "failed", error: "boom", cost_usd: null }),
      run({ run_id: "r-r", status: "running", cost_usd: null }),
    ]);
    expect(screen.queryByText(/ tok · /)).not.toBeInTheDocument();
  });
});
