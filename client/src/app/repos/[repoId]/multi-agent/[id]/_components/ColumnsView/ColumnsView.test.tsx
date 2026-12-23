import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentColumn, MultiAgentRun } from "@devdigest/shared";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { column, finding, multiRun } from "../test-fixtures";
import { ColumnsView } from "./ColumnsView";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function show(run: MultiAgentRun, also = new Map<string, string[]>()) {
  const onOpenFinding = vi.fn();
  const onOpenTrace = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent, prReview }}>
      <ColumnsView run={run} alsoFlagged={also} onOpenFinding={onOpenFinding} onOpenTrace={onOpenTrace} />
    </NextIntlClientProvider>,
  );
  return { onOpenFinding, onOpenTrace };
}

const one = (over: Partial<AgentColumn>) => multiRun([column("r1", "Security", over)]);
const region = (name = "Security") => screen.getByRole("region", { name });

describe("ColumnsView", () => {
  it("shows a done column: status, time, cost, score and its findings in severity order", () => {
    const { onOpenFinding, onOpenTrace } = show(
      one({
        findings: [
          finding("low", { severity: "SUGGESTION" }),
          finding("high", { severity: "CRITICAL", start_line: 3, end_line: 5, accepted_at: "2026-12-22T14:00:00Z" }),
          finding("no", { dismissed_at: "2026-12-22T14:00:00Z" }),
        ],
      }),
      new Map([["high", ["General"]]]),
    );
    expect(region()).toHaveTextContent("done · 28.4s · $0.0060");
    expect(within(region()).getByText("38")).toBeInTheDocument();
    const rows = within(region()).getAllByRole("button", { name: /Title/ });
    expect(rows.map((r) => r.textContent)).toEqual([
      "CRITICALTitle highsrc/config.ts:3-5Also: GeneralAccepted",
      "WARNINGTitle nosrc/config.ts:12Dismissed",
      "SUGGESTIONTitle lowsrc/config.ts:12",
    ]);
    expect(within(region()).getByText("3 findings")).toBeInTheDocument();
    fireEvent.click(rows[0]!);
    expect(onOpenFinding).toHaveBeenCalledWith("r1", "high");
    fireEvent.click(within(region()).getByRole("button", { name: "View trace" }));
    expect(onOpenTrace).toHaveBeenCalledWith("r1");
  });

  it("counts the time of a running agent from the start of the run, in both phases", () => {
    vi.useFakeTimers({ now: new Date("2026-12-22T14:05:12.000Z") });
    show(
      multiRun([
        column("r1", "Security", { status: "running", phase: "preparing", findings: null, score: null }),
        column("r2", "Performance", { status: "running", phase: "reviewing", findings: null, score: null }),
      ]),
    );
    expect(region()).toHaveTextContent("running · 12s");
    expect(region()).toHaveTextContent("Preparing the diff…");
    expect(region("Performance")).toHaveTextContent("Reviewing the diff…");
  });

  it.each([
    ["done without findings", {}, "No findings."],
    ["failed", { status: "failed", error: "OPENROUTER_API_KEY is not configured", findings: null }, "OPENROUTER_API_KEY is not configured"],
    ["failed without a message", { status: "failed", findings: null }, "The run stopped without an error message."],
    ["cancelled", { status: "cancelled", findings: null }, "Stopped by you."],
    ["deleted review", { findings: null }, "Results were deleted."],
  ] as const)("%s", (_name, over, text) => {
    show(one(over as Partial<AgentColumn>));
    expect(region()).toHaveTextContent(text);
    expect(within(region()).getByRole("button", { name: "View trace" })).toBeInTheDocument();
  });

  it("a timed-out column is failed, with its reason and an unknown cost", () => {
    show(one({ status: "failed", error: "Timed out after 10 minutes", cost_usd: null, duration_ms: 600_000, findings: null }));
    expect(region()).toHaveTextContent("failed · 10m 00s · —");
    expect(region()).toHaveTextContent("Timed out after 10 minutes");
  });

  it("keeps the results of a deleted agent and names an agent without a name", () => {
    show(multiRun([column("r1", "Old", { agent_id: null, agent_name: null, findings: [finding("f1")] })]));
    expect(region("Agent")).toHaveTextContent("deleted agent");
    expect(region("Agent")).toHaveTextContent("Title f1");
  });

  it("shows markup from an agent as text", () => {
    const title = "<img src=x onerror=alert(1)>";
    show(one({ findings: [finding("f1", { title })] }));
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });
});
