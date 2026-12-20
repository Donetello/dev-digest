import Link from "next/link";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type { AgentListItem, EvalCase } from "@devdigest/shared";
import { evalCase, evalRun, renderEval, stubFetch, type Call } from "@/test/eval-fixtures";
import { EvalsPanel } from "./EvalsPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOST_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const HOST_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function agent(id: string, name: string): AgentListItem {
  return {
    id,
    name,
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
  };
}

const withStatus = (id: string, name: string, status: EvalCase["last_result"]["status"], extra: object = {}): EvalCase =>
  evalCase({
    id,
    name,
    last_result: { ...evalCase().last_result, status, ...extra },
  });

const CASES = [
  withStatus("c1", "stripe-key-leak", "passed", { expected: 1, got: 1 }),
  withStatus("c2", "ssrf-webhook", "failed", { expected: 1, got: 0 }),
  withStatus("c3", "missing-retry-after", "never_run"),
  withStatus("c4", "service-role-in-client", "stale"),
  { ...withStatus("c5", "clean-refactor", "passed", { expected: 0, got: 0 }), expectations: [] },
];

interface Setup {
  cases?: EvalCase[];
  runs?: ReturnType<typeof evalRun>[];
  agents?: AgentListItem[];
  extra?: Record<string, (c: Call) => unknown>;
}
function routes({ cases = CASES, runs = [], agents = [agent(HOST_A, "Security Reviewer")], extra = {} }: Setup = {}) {
  return {
    "GET /eval-cases": () => ({ cases, dataset_version: 7 }),
    "GET /eval-runs": () => runs,
    "GET /agents": () => agents,
    ...extra,
  };
}

const AGENT = { kind: "agent", id: "a1", name: "Security Reviewer" } as const;
const SKILL = { kind: "skill", id: "s1", name: "sql-injection", version: 5 } as const;

describe("EvalsPanel - agent", () => {
  it("AC-59: cards show the latest and previous done runs and the summary line", async () => {
    const runs = [
      evalRun({ id: "r2", started_at: "2026-05-29T09:14:00Z", recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, cases_passed: 17, cases_total: 20 }),
      evalRun({ id: "r1", started_at: "2026-05-20T09:14:00Z", recall: 0.78, precision: 0.93, grounding_pass_rate: 0.95 }),
    ];
    stubFetch(routes({ runs }));
    renderEval(<EvalsPanel owner={AGENT} headerAction={<Link href="/eval/a1">View full dashboard →</Link>} />);
    await screen.findByText("82%");
    expect(screen.getByText("↑4 pt")).toBeInTheDocument();
    expect(screen.getByText("↓2 pt")).toBeInTheDocument();
    expect(screen.getByText("17/20")).toBeInTheDocument();
    expect(screen.getByText(/^dataset v7 · agent v7 · gpt-4\.1 · 2 trials · \$0\.24 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} · 2 invalid citations · 4 unlabelled$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View full dashboard →" })).toBeInTheDocument();
  });

  it("lists the case rows with status words, sub-lines, tags and named actions", async () => {
    stubFetch(routes());
    renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("stripe-key-leak");
    expect(screen.getByText("2 / 5 passing")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "passed" })).toHaveLength(2);
    expect(screen.getByRole("img", { name: "failed" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "never run" })).toBeInTheDocument();
    expect(screen.getByText("expected 1 finding, got 0")).toBeInTheDocument();
    expect(screen.getAllByText("CRITICAL · security").length).toBeGreaterThan(0);
    expect(screen.getByText("empty []")).toBeInTheDocument();
    for (const verb of ["Run", "Edit", "Delete"]) {
      expect(screen.getByRole("button", { name: `${verb} stripe-key-leak` })).toBeInTheDocument();
    }
  });

  it("AC-60: a stale case reads edited since last run", async () => {
    stubFetch(routes());
    renderEval(<EvalsPanel owner={AGENT} />);
    const row = (await screen.findByText("service-role-in-client")).closest("li")!;
    expect(within(row).getByText("edited since last run")).toBeInTheDocument();
    expect(within(row).getByRole("img", { name: "edited since last run" })).toBeInTheDocument();
  });

  it("with cases but no run the cards show dashes and 'No runs yet'", async () => {
    stubFetch(routes());
    renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("No runs yet");
    expect(screen.getAllByText("—")).toHaveLength(4);
  });

  it("a row Run starts a single-case run with only the case id and shows Running… until it ends", async () => {
    let polls = 0;
    const run = evalRun({ id: "11111111-1111-4111-8111-aaaaaaaaaaaa", scope: "single_case", status: "running", case_id: "c1" });
    const calls = stubFetch(
      routes({
        extra: {
          "POST /agents/a1/eval-runs": () => run,
          [`GET /eval-runs/${run.id}`]: () => {
            polls += 1;
            return polls < 2 ? run : { ...run, status: "done" };
          },
        },
      }),
    );
    renderEval(<EvalsPanel owner={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Run stripe-key-leak" }));
    await screen.findByRole("button", { name: "Running…" });
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ case_id: "c1" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Running…" })).toBeNull(), { timeout: 4000 });
    expect(screen.getByRole("button", { name: "Run stripe-key-leak" })).toBeInTheDocument();
  });

  it("shows the running line, blocks Run all evals, and cancels after the confirmation", async () => {
    const running = evalRun({ id: "rr", status: "running", case_trials_completed: 3, case_trials_total: 8, recall: null, precision: null, grounding_pass_rate: null });
    const calls = stubFetch(routes({ runs: [running], extra: { "POST /eval-runs/rr/cancel": () => ({ ...running, status: "cancelled" }) } }));
    renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("Running · 3/8 case trials");
    expect(screen.getByRole("button", { name: "Run all evals" })).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Cancel run" }));
    const ask = screen.getByRole("dialog", { name: "Cancel this run?" });
    expect(within(ask).getByText("Finished case trials are kept, the run gets no metrics.")).toBeInTheDocument();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep running" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Cancel run" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel run" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.path === "/eval-runs/rr/cancel")).toBe(true));
  });

  it("shows the cancelled and the failed line above the cards, which keep the last done run", async () => {
    const done = evalRun({ id: "d", started_at: "2026-05-01T00:00:00Z" });
    stubFetch(routes({ runs: [evalRun({ id: "x", status: "cancelled", started_at: "2026-05-09T00:00:00Z", case_trials_completed: 3, case_trials_total: 8 }), done] }));
    const first = renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("Last run cancelled at 3/8 case trials");
    expect(screen.getByText("82%")).toBeInTheDocument();
    first.unmount();
    cleanup();

    stubFetch(routes({ runs: [evalRun({ id: "y", status: "failed", error: "no key", started_at: "2026-05-09T00:00:00Z" }), done] }));
    renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("Last run failed: no key");
    expect(screen.getByText("82%")).toBeInTheDocument();
  });

  it("asks before deleting a case and then deletes it", async () => {
    const calls = stubFetch(routes({ extra: { "DELETE /eval-cases/c2": () => undefined } }));
    renderEval(<EvalsPanel owner={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete ssrf-webhook" }));
    const ask = screen.getByRole("dialog", { name: "Delete eval case ssrf-webhook?" });
    expect(within(ask).getByText("Past runs keep their copy.")).toBeInTheDocument();
    fireEvent.click(within(ask).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE" && c.path === "/eval-cases/c2")).toBe(true));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("with no cases shows the empty state, and New eval case opens an empty editor", async () => {
    stubFetch(routes({ cases: [] }));
    renderEval(<EvalsPanel owner={AGENT} />);
    await screen.findByText("No eval cases yet");
    expect(screen.getByText("Create one to assert this agent's expected findings on a sample diff.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New eval case" }));
    expect(screen.getByRole("dialog", { name: "New eval case" })).toBeInTheDocument();
  });

  it("Edit opens the Case Editor of that case and Run all evals opens the Run eval dialog", async () => {
    stubFetch(routes());
    renderEval(<EvalsPanel owner={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit stripe-key-leak" }));
    expect(await screen.findByRole("dialog", { name: "Eval case · stripe-key-leak" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    expect(await screen.findByRole("dialog", { name: "Run eval · Security Reviewer" })).toBeInTheDocument();
  });
});

describe("EvalsPanel - skill", () => {
  const SKILL_RUN = (host: string, over: object = {}) =>
    evalRun({ owner_kind: "skill", owner_id: "s1", owner_name: "sql-injection", host_agent_id: host, skill_version: 5, status: "failed", error: "x", ...over });

  it("AC-59: the summary line names the skill version and the host", async () => {
    stubFetch(routes({ runs: [SKILL_RUN(HOST_A, { status: "done", error: null })] }));
    renderEval(<EvalsPanel owner={SKILL} />);
    await screen.findByText(/^skill v5 · host Security Reviewer v7 · dataset v7 · gpt-4\.1 · 2 trials/);
  });

  it("AC-95: Run on a row uses the host of the latest full run, with 1 trial and no dialog", async () => {
    const started = SKILL_RUN(HOST_A, { id: "11111111-1111-4111-8111-bbbbbbbbbbbb", scope: "single_case", status: "running" });
    const calls = stubFetch(
      routes({
        runs: [SKILL_RUN(HOST_A)],
        agents: [agent(HOST_A, "Security Reviewer"), agent(HOST_B, "Mentor")],
        extra: { "POST /skills/s1/eval-runs": () => started, [`GET /eval-runs/${started.id}`]: () => started },
      }),
    );
    renderEval(<EvalsPanel owner={SKILL} />);
    fireEvent.click(await screen.findByRole("button", { name: "Run stripe-key-leak" }));
    await screen.findByRole("button", { name: "Running…" });
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ trials: 1, case_id: "c1", host_agent_id: HOST_A });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("AC-96: with no run the Run eval dialog asks for the host first, without trials", async () => {
    const started = SKILL_RUN(HOST_B, { id: "11111111-1111-4111-8111-cccccccccccc", scope: "single_case", status: "running" });
    const calls = stubFetch(
      routes({
        agents: [agent(HOST_A, "Security Reviewer"), agent(HOST_B, "Mentor")],
        extra: { "POST /skills/s1/eval-runs": () => started, [`GET /eval-runs/${started.id}`]: () => started },
      }),
    );
    renderEval(<EvalsPanel owner={SKILL} />);
    fireEvent.click(await screen.findByRole("button", { name: "Run stripe-key-leak" }));
    const dialog = await screen.findByRole("dialog", { name: "Run case · stripe-key-leak" });
    expect(within(dialog).queryByRole("radio")).toBeNull();
    await within(dialog).findByLabelText("Host agent");
    fireEvent.change(within(dialog).getByLabelText("Host agent"), { target: { value: HOST_B } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Run case" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")!.body).toEqual({ trials: 1, case_id: "c1", host_agent_id: HOST_B });
    await screen.findByRole("button", { name: "Running…" });
  });

  it("AC-96: the same dialog opens when the host of the latest run was deleted", async () => {
    stubFetch(routes({ runs: [SKILL_RUN(HOST_B)], agents: [agent(HOST_A, "Security Reviewer")] }));
    renderEval(<EvalsPanel owner={SKILL} />);
    fireEvent.click(await screen.findByRole("button", { name: "Run stripe-key-leak" }));
    const dialog = await screen.findByRole("dialog", { name: "Run case · stripe-key-leak" });
    await within(dialog).findByLabelText("Host agent");
  });

  it("EC-32: with no agent in the workspace every run is blocked and says why", async () => {
    const calls = stubFetch(routes({ agents: [] }));
    renderEval(<EvalsPanel owner={SKILL} />);
    await screen.findByText("Create an agent to run skill evals");
    expect(screen.getByRole("button", { name: "Run all evals" })).toHaveAttribute("aria-disabled", "true");
    const row = screen.getByRole("button", { name: "Run stripe-key-leak" });
    expect(row).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(row);
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("has no dashboard link of its own", async () => {
    stubFetch(routes());
    renderEval(<EvalsPanel owner={SKILL} />);
    await screen.findByText("stripe-key-leak");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
