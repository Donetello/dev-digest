import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { LocationTake, MultiAgentRun } from "@devdigest/shared";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { PrContextProvider } from "../../../../_components/pr-context";
import { column, finding, HEAD, location, multiRun } from "../test-fixtures";
import { Disagreements } from "./Disagreements";

afterEach(cleanup);

function show(run: MultiAgentRun) {
  const onOpenFinding = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent, prReview }}>
      <PrContextProvider repoFullName="acme/api" headSha={run.head_sha}>
        <Disagreements run={run} onOpenFinding={onOpenFinding} />
      </PrContextProvider>
    </NextIntlClientProvider>,
  );
  return { onOpenFinding };
}

const take = (run_id: string, state: LocationTake["state"], ids: string[] = []): LocationTake => ({
  run_id,
  agent_name: `Agent ${run_id}`,
  state,
  severity: state === "flagged" ? "WARNING" : null,
  finding_ids: ids,
});

const columns = () => [
  column("r1", "Agent r1", {
    findings: [finding("f1", { suggestion: "Set the header", confidence: 0.98, start_line: 52, end_line: 54 })],
  }),
  column("r2", "Agent r2", { findings: [finding("f2")] }),
  column("r3", "Agent r3", { status: "failed", findings: null }),
  column("r4", "Agent r4", { status: "cancelled", findings: null }),
  column("r5", "Agent r5", { findings: null }),
  column("r6", "Agent r6", { status: "running", findings: null }),
];

const conflict = location({
  title: "Retry-After header omitted",
  start_line: 52,
  end_line: 52,
  is_conflict: true,
  groups: [{ finding_ids: ["f1", "f2"] }],
  takes: [
    take("r1", "flagged", ["f1"]),
    take("r2", "did_not_flag"),
    take("r3", "no_result"),
    take("r4", "no_result"),
    take("r5", "no_result"),
    take("r6", "running"),
  ],
});

const three = [
  conflict,
  location({ title: "Second conflict", start_line: 1, end_line: 1, is_conflict: true }),
  location({ title: "Agreement", start_line: 2, end_line: 2 }),
];

const rows = () => screen.queryAllByRole("article");
const toggle = () => screen.getByRole("switch", { name: "Show only conflicts" });

describe("Disagreements", () => {
  it("AC-43: three rows, two with the switch on", () => {
    show(multiRun(columns(), { locations: three }));
    expect(rows()).toHaveLength(3);
    expect(screen.getAllByText("Conflict")).toHaveLength(2);
    expect(toggle()).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-checked", "true");
    expect(rows()).toHaveLength(2);
  });

  it("shows one cell of every kind, and links the place to the commit of the run", () => {
    show(multiRun(columns(), { locations: [conflict] }));
    const cells = within(rows()[0]!).getAllByRole("listitem");
    expect(cells.map((c) => c.textContent)).toEqual([
      "Agent r1WARNINGTitle f1",
      "Agent r2did not flag",
      "Agent r3no result · failed",
      "Agent r4no result · cancelled",
      "Agent r5no result · deleted",
      "Agent r6still running",
    ]);
    expect(screen.getByRole("link", { name: "src/config.ts:52" })).toHaveAttribute(
      "href",
      `https://github.com/acme/api/blob/${HEAD}/src/config.ts#L52`,
    );
  });

  it("heads a group of two and keeps every finding's own content; its link opens it", () => {
    const { onOpenFinding } = show(multiRun(columns(), { locations: [conflict] }));
    const show2 = screen.getByRole("button", { name: "Show 2 original findings" });
    expect(show2).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(show2);
    expect(screen.getByRole("heading", { name: "Similar findings · Agent r1, Agent r2" })).toBeInTheDocument();
    expect(screen.getByText("Rationale f1")).toBeInTheDocument();
    expect(screen.getByText("Rationale f2")).toBeInTheDocument();
    expect(screen.getByText("Set the header")).toBeInTheDocument();
    expect(screen.getByText("src/config.ts:52-54")).toBeInTheDocument();
    expect(screen.getByText(/98/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Open in Tabs" })[1]!);
    expect(onOpenFinding).toHaveBeenCalledWith("r2", "f2");
  });

  it("no finished agent yet", () => {
    show(multiRun([column("r1", "A", { status: "running", findings: null })]));
    expect(screen.getByText("Comparison appears when agents finish.")).toBeInTheDocument();
  });

  it("fewer than two results keeps the locations below the sentence", () => {
    show(multiRun([column("r1", "A"), column("r2", "B", { status: "failed", findings: null })], { locations: [conflict] }));
    expect(screen.getByText("Comparison needs at least two agents with a result.")).toBeInTheDocument();
    expect(rows()).toHaveLength(1);
  });

  it("nothing flagged", () => {
    show(multiRun([column("r1", "A"), column("r2", "B")]));
    expect(screen.getByText("No agent flagged anything in this pull request.")).toBeInTheDocument();
  });

  it("when the switch hides everything, offers all locations again", () => {
    show(multiRun([column("r1", "A"), column("r2", "B")], { locations: [three[2]!] }));
    fireEvent.click(toggle());
    expect(rows()).toHaveLength(0);
    expect(screen.getByText("No conflicts — the agents agree on every flagged location.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show all locations" }));
    expect(rows()).toHaveLength(1);
  });
});
