/**
 * The agent picker against a stubbed fetch, with the real `Providers`, so "no toast" means no toast.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { Providers } from "@/lib/providers";

const m = vi.hoisted(() => ({ push: vi.fn(), error: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: vi.fn() }),
  usePathname: () => "/",
}));
vi.mock("@/lib/toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/toast")>();
  return { ...actual, notify: { ...actual.notify, error: m.error } };
});

import { AgentPicker } from "./AgentPicker";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const fail = (status: number, code: string, details?: unknown) =>
  json({ error: { code, message: code, details } }, status);

const agent = (id: string, name: string, enabled = true) => ({ id, name, enabled, model: "gpt-4.1" });
const THREE = [agent("a1", "Security"), agent("a2", "Performance"), agent("a3", "Tests", false)];
const ESTIMATES = [
  { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06, runs_used: 3 },
  { agent_id: "a2", duration_ms: 7400, cost_usd: 0.05, runs_used: 3 },
];

let agents: () => Response;
let estimates: () => Response;
let start: () => Response;
let starts: unknown[] = [];

beforeEach(() => {
  starts = [];
  agents = () => json(THREE);
  estimates = () => json(ESTIMATES);
  start = () => json({ id: "m1", pr_id: "p1", runs: [] }, 202);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/agents")) return agents();
      if (url.endsWith("/agents/run-estimates")) return estimates();
      if (url.endsWith("/pulls/p1/multi-agent-run")) {
        starts.push(JSON.parse(String(init?.body)));
        return start();
      }
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function open(props: Partial<{ hasDiff: boolean; merged: boolean }> = {}) {
  render(
    <Providers>
      <NextIntlClientProvider locale="en" messages={{ multiAgent, prReview }}>
        <AgentPicker repoId="r1" prId="p1" hasDiff merged={false} {...props} />
      </NextIntlClientProvider>
    </Providers>,
  );
  const trigger = screen.getByRole("button", { name: "Run Review" });
  fireEvent.click(trigger);
  return trigger;
}

const box = (name: string) => screen.findByRole("checkbox", { name });
const runButton = (n: number) => screen.getByRole("button", { name: `Run multi-agent review (${n})` });
const inactive = (el: HTMLElement) => expect(el).toHaveAttribute("aria-disabled", "true");

describe("AgentPicker", () => {
  it("checks the enabled agents, starts one run with exactly the checked ones and opens it (AC-2, AC-3)", async () => {
    open();
    expect(await box("Security")).toBeChecked();
    expect(await box("Tests")).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Tests" })).toHaveAccessibleDescription(/disabled/);
    expect(await screen.findByText("≈ 8.2s · $0.1100 · from past runs")).toBeInTheDocument();
    expect(screen.getByText("~7s")).toBeInTheDocument();

    fireEvent.click(runButton(2));
    fireEvent.click(runButton(2));
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/repos/r1/multi-agent/m1"));
    expect(starts).toEqual([{ agent_ids: ["a1", "a2"] }]);
  });

  it("a rejected start shows its text in place, without a toast, with the same agents checked (AC-4)", async () => {
    start = () => fail(422, "no_diff");
    open();
    fireEvent.click(await box("Performance"));
    fireEvent.click(runButton(1));
    expect(await screen.findByRole("alert")).toHaveTextContent("This pull request has no diff to review.");
    expect(await box("Security")).toBeChecked();
    expect(await box("Performance")).not.toBeChecked();
    expect(m.error).not.toHaveBeenCalled();
    expect(m.push).not.toHaveBeenCalled();
  });

  it("a run already in progress is linked", async () => {
    start = () => fail(409, "multi_run_in_progress", { id: "m7" });
    open();
    await box("Security");
    fireEvent.click(runButton(2));
    expect(await screen.findByRole("link", { name: "View results" })).toHaveAttribute("href", "/repos/r1/multi-agent/m7");
    expect(screen.getByRole("alert")).toHaveTextContent("A multi-agent review of this pull request is already running.");
  });

  it("keeps Run inactive with no agent and with more than 8, and names the reason (AC-5)", async () => {
    agents = () => json(Array.from({ length: 9 }, (_, i) => agent(`a${i}`, `Agent ${i}`)));
    open();
    await box("Agent 0");
    expect(screen.getByRole("checkbox", { name: "Agent 8" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Agent 8" }));
    expect(screen.getByText("Choose at most 8 agents")).toBeInTheDocument();
    inactive(runButton(9));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Choose at least one agent")).toBeInTheDocument();
    inactive(runButton(0));
    fireEvent.click(runButton(0));
    expect(starts).toEqual([]);
  });

  it("without a diff shows the notice and sends nothing (AC-8)", async () => {
    open({ hasDiff: false });
    await box("Security");
    expect(screen.getByText("This pull request has no diff to review.")).toBeInTheDocument();
    inactive(runButton(2));
    fireEvent.click(runButton(2));
    expect(starts).toEqual([]);
  });

  it("says that a merged PR's review is informational and still runs it", async () => {
    open({ merged: true });
    await box("Security");
    expect(screen.getByText("Already merged — review is informational")).toBeInTheDocument();
    expect(runButton(2)).toHaveAttribute("aria-disabled", "false");
  });

  it("allows the run when the estimates are not loaded", async () => {
    estimates = () => fail(400, "bad");
    open();
    await box("Security");
    expect(await screen.findByText("No estimate yet")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(3);
    fireEvent.click(runButton(2));
    await waitFor(() => expect(starts).toHaveLength(1));
  });

  it("offers Retry when the agents are not loaded", async () => {
    agents = () => fail(400, "bad");
    open();
    const retry = await screen.findByRole("button", { name: "Retry" }, { timeout: 4000 });
    agents = () => json(THREE);
    fireEvent.click(retry);
    expect(await box("Security")).toBeChecked();
  });

  it("without agents leads to the Agents page", async () => {
    agents = () => json([]);
    open();
    expect(await screen.findByRole("link", { name: "No agents yet — create one" })).toHaveAttribute("href", "/agents");
    expect(screen.queryByRole("button", { name: /Run multi-agent review/ })).not.toBeInTheDocument();
  });

  it("Escape closes the menu and returns the focus; the next opening starts over", async () => {
    const trigger = open();
    fireEvent.click(await box("Security"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(await box("Security")).toBeChecked();
  });
});
