import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MultiAgentRun } from "@devdigest/shared";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import { column, HEAD, multiRun } from "../test-fixtures";
import { RunHeader } from "./RunHeader";

const m = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function show(run: MultiAgentRun, headChanged = false) {
  const onViewChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
      <RunHeader
        repoId="r1"
        run={run}
        prNumber={482}
        prTitle="Add rate limiting"
        headChanged={headChanged}
        repoFullName="acme/api"
        view="columns"
        onViewChange={onViewChange}
      />
    </NextIntlClientProvider>,
  );
  return { onViewChange };
}

const done = column("r1", "Security", { cost_usd: 0.006 });
const running = column("r2", "Performance", { status: "running", cost_usd: null });
const failed = column("r3", "General", { status: "failed", cost_usd: null });

describe("RunHeader", () => {
  it("while running counts the finished agents and the unknown costs among them", () => {
    show(multiRun([done, running, failed]));
    expect(
      screen.getByText("2 of 3 finished · $0.0060 so far, agents only · cost unknown for 1 agent"),
    ).toBeInTheDocument();
    expect(screen.getByText("3 agents · parallel")).toBeInTheDocument();
  });

  it("when finished shows the longest time and the cost", () => {
    show(multiRun([done]));
    expect(screen.getByText("1 agent · 41.0s total · $0.0123 agents only")).toBeInTheDocument();
    expect(screen.getByText("1 agent · parallel")).toBeInTheDocument();
  });

  it("AC-70, AC-71: links the PR and the commit of the run, and says that the head changed", () => {
    show(multiRun([done]), true);
    expect(screen.getByRole("link", { name: "#482 Add rate limiting" })).toHaveAttribute("href", "/repos/r1/pulls/482");
    expect(screen.getByRole("link", { name: "commit a1b2c3d" })).toHaveAttribute(
      "href",
      `https://github.com/acme/api/commit/${HEAD}`,
    );
    expect(screen.getByText("PR head changed since this run")).toBeInTheDocument();
  });

  it("starts a new review with the PR and agents of the run, and switches the view", () => {
    const { onViewChange } = show(multiRun([done]));
    expect(screen.queryByText("PR head changed since this run")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start new review" }));
    expect(m.push).toHaveBeenCalledWith("/repos/r1/multi-agent/new?pr=482&agents=agent-r1");
    expect(screen.getByRole("button", { name: "Columns" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Tabs" }));
    expect(onViewChange).toHaveBeenCalledWith("tabs");
  });
});
