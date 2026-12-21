import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentListItem } from "@devdigest/shared";
import { Providers } from "@/lib/providers";
import { ALL_MESSAGES, apiError, evalCase, evalRun, renderEval, stubFetch } from "@/test/eval-fixtures";
import { RunEvalDialog } from "./RunEvalDialog";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function agent(over: Partial<AgentListItem> = {}): AgentListItem {
  return {
    id: "a1",
    name: "Security Reviewer",
    description: "",
    provider: "openai",
    model: "gpt-4.1",
    system_prompt: "x",
    enabled: true,
    version: 7,
    strategy: "single-pass",
    ci_fail_on: "critical",
    repo_intel: true,
    skill_count: 0,
    ...over,
  };
}

const cases = (n: number) =>
  Array.from({ length: n }, (_, i) => evalCase({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `c${i}` }));

function routes(over: { agents?: AgentListItem[]; n?: number; runs?: ReturnType<typeof evalRun>[]; kind?: string } = {}) {
  return {
    "GET /agents": () => over.agents ?? [agent()],
    "GET /eval-cases": () => ({ cases: cases(over.n ?? 8), dataset_version: 7 }),
    "GET /eval-runs": () => over.runs ?? [],
  };
}

const AGENT_OWNER = { kind: "agent", id: "a1", name: "Security Reviewer" } as const;
const SKILL_OWNER = { kind: "skill", id: "s1", name: "sql-injection" } as const;

function open(props: Partial<React.ComponentProps<typeof RunEvalDialog>> = {}) {
  const onStarted = vi.fn();
  const onClose = vi.fn();
  const view = renderEval(
    <RunEvalDialog owner={AGENT_OWNER} variant="full" onStarted={onStarted} onClose={onClose} {...props} />,
  );
  return { ...view, onStarted, onClose };
}

describe("RunEvalDialog - full run", () => {
  it("AC-43: shows the cases, the review calls and Run eval (8); more trials, more calls", async () => {
    stubFetch(routes());
    open();
    await screen.findByText("8 cases · dataset v7 · agent v7 · gpt-4.1");
    expect(screen.getByRole("dialog", { name: "Run eval · Security Reviewer" })).toBeInTheDocument();
    expect(screen.getByText("This makes 8 review calls to openai.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run eval (8)" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "1 trial" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "2 trials" }));
    expect(screen.getByText("This makes 16 review calls to openai.")).toBeInTheDocument();
  });

  it("AC-43: a map-reduce agent makes at least that many calls", async () => {
    stubFetch(routes({ agents: [agent({ strategy: "map-reduce" })] }));
    open();
    await screen.findByText("This makes at least 8 review calls to openai.");
  });

  it("AC-93: the estimate is the last run's cost per case trial times cases and trials", async () => {
    // $0.24 over 8 case trials = $0.03 each; 10 cases
    stubFetch(routes({ n: 10, runs: [evalRun({ cost_usd: 0.24, case_trials_total: 8 })] }));
    open();
    await screen.findByText(/Estimated cost ≈ \$0\.30/);
    fireEvent.click(screen.getByRole("radio", { name: "2 trials" }));
    expect(screen.getByText(/Estimated cost ≈ \$0\.60/)).toBeInTheDocument();
  });

  it("AC-94: no basis and a changed model each have their own text", async () => {
    stubFetch(routes());
    const first = open();
    await screen.findByText("No estimate yet");
    first.unmount();
    cleanup();

    stubFetch(routes({ runs: [evalRun({ model: "gpt-4o" })] }));
    open();
    await screen.findByText("No estimate: model changed since the last run");
  });

  it("starts the run with the chosen trials, then reports it and closes", async () => {
    const run = evalRun({ status: "running" });
    const calls = stubFetch({ ...routes(), "POST /agents/a1/eval-runs": () => run });
    const { onStarted, onClose } = open();
    await screen.findByText("This makes 8 review calls to openai.");
    fireEvent.click(screen.getByRole("radio", { name: "2 trials" }));
    fireEvent.click(screen.getByRole("button", { name: "Run eval (8)" }));
    await waitFor(() => expect(onStarted).toHaveBeenCalledWith(run));
    expect(onClose).toHaveBeenCalled();
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ trials: 2 });
  });

  it("shows llm_key_missing as text with a link to Settings and no toast", async () => {
    stubFetch({
      ...routes(),
      "POST /agents/a1/eval-runs": () => apiError(422, "llm_key_missing", "server-said-no-key"),
    });
    const onClose = vi.fn();
    // The app's real provider stack: its mutation cache raises a toast for every mutation error that
    // is not shown in place.
    render(
      <NextIntlClientProvider locale="en" messages={ALL_MESSAGES}>
        <Providers>
          <RunEvalDialog owner={AGENT_OWNER} variant="full" onStarted={vi.fn()} onClose={onClose} />
        </Providers>
      </NextIntlClientProvider>,
    );
    await screen.findByText("This makes 8 review calls to openai.");
    fireEvent.click(screen.getByRole("button", { name: "Run eval (8)" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("There is no API key for openai.");
    expect(screen.getByRole("link", { name: "Add a key in Settings" })).toHaveAttribute("href", "/settings/api-keys");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText("server-said-no-key")).toBeNull();
    // busy only while pending: the button works again
    expect(screen.getByRole("button", { name: "Run eval (8)" })).toHaveAttribute("aria-disabled", "false");
  });

  it("Escape closes the dialog and focus returns to the control that opened it", async () => {
    stubFetch(routes());
    function Host() {
      const [shown, setShown] = React.useState(false);
      return (
        <>
          <button onClick={() => setShown(true)}>Run all evals</button>
          {shown && (
            <RunEvalDialog owner={AGENT_OWNER} variant="full" onStarted={() => {}} onClose={() => setShown(false)} />
          )}
        </>
      );
    }
    renderEval(<Host />);
    const opener = screen.getByRole("button", { name: "Run all evals" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByText("8 cases · dataset v7 · agent v7 · gpt-4.1");
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });
});

describe("RunEvalDialog - skill", () => {
  const AGENTS = [agent({ id: "a1", name: "Security Reviewer" }), agent({ id: "a2", name: "Mentor", model: "gpt-4o", version: 3 })];

  it("a full run asks for the host agent and sends it", async () => {
    const calls = stubFetch({ ...routes({ agents: AGENTS }), "POST /skills/s1/eval-runs": () => evalRun({ owner_kind: "skill" }) });
    open({ owner: SKILL_OWNER });
    await screen.findByLabelText("Host agent");
    fireEvent.change(screen.getByLabelText("Host agent"), { target: { value: "a2" } });
    expect(await screen.findByText("8 cases · dataset v7 · host Mentor v3 · gpt-4o")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run eval (8)" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ trials: 1, host_agent_id: "a2" });
  });

  it("AC-96: the single-case variant has a host select, no trials, 1 call and names the chosen host", async () => {
    const calls = stubFetch({ ...routes({ agents: AGENTS }), "POST /skills/s1/eval-runs": () => evalRun({ owner_kind: "skill" }) });
    const { onStarted } = open({ owner: SKILL_OWNER, variant: "single_case", caseId: "case-1", caseName: "stripe-key-leak" });
    await screen.findByLabelText("Host agent");
    expect(screen.getByRole("dialog", { name: "Run case · stripe-key-leak" })).toBeInTheDocument();
    expect(screen.getByText("1 case · dataset v7")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByText("This makes 1 review call to openai.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Host agent"), { target: { value: "a2" } });
    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    await waitFor(() => expect(onStarted).toHaveBeenCalled());
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ trials: 1, case_id: "case-1", host_agent_id: "a2" });
  });

  it("without an agent it says so and blocks Run", async () => {
    const calls = stubFetch(routes({ agents: [] }));
    open({ owner: SKILL_OWNER });
    await screen.findByText("Create an agent to run skill evals");
    const run = screen.getByRole("button", { name: /^Run eval/ });
    expect(run).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(run);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
});
