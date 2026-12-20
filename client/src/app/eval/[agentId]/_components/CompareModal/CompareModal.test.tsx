import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type { EvalRunComparison } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { apiError, evalRun, renderEval, stubFetch, type Route } from "@/test/eval-fixtures";
import { CompareModal } from "./CompareModal";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OLD_ID = "11111111-1111-4111-8111-111111111111";
const NEW_ID = "22222222-2222-4222-8222-222222222222";
const AGENT_ID = "a1";
const CASE_A = "33333333-3333-4333-8333-333333333333";
const CASE_B = "44444444-4444-4444-8444-444444444444";

const metrics = (recall: number, precision: number, grounding: number) => ({
  recall,
  precision,
  grounding_pass_rate: grounding,
  invalid_citations: 0,
  cases_passed: 0,
});

function comparison(over: Partial<EvalRunComparison> = {}, prompts: [string, string] = ["a\nb", "a\nb"]): EvalRunComparison {
  return {
    older: evalRun({ id: OLD_ID, agent_version: 6, recall: 0.78, precision: 0.93, grounding_pass_rate: 0.94, cost_usd: 0.21, invalid_citations: 3, cases_passed: 16, cases_total: 20, dataset_version: 7, system_prompt: prompts[0], started_at: "2026-05-20T09:00:00Z" }),
    newer: evalRun({ id: NEW_ID, agent_version: 7, recall: 0.82, precision: 0.91, grounding_pass_rate: 0.94, cost_usd: 0.23, invalid_citations: 2, cases_passed: 17, cases_total: 20, dataset_version: 7, system_prompt: prompts[1], started_at: "2026-05-29T09:00:00Z" }),
    dataset_differs: false,
    shared: { cases: 17, older: metrics(0.79, 0.94, 0.94), newer: metrics(0.83, 0.92, 0.95) },
    changed_cases: [],
    ...over,
  };
}

function open(cmp: EvalRunComparison, routes: Record<string, Route> = {}, agentVersion = 6) {
  const onClose = vi.fn();
  const calls = stubFetch({
    [`GET /eval-runs/compare`]: () => cmp,
    [`GET /agents/${AGENT_ID}`]: () => ({ id: AGENT_ID, name: "Security Reviewer", version: agentVersion }),
    ...routes,
  });
  renderEval(
    <ToastProvider>
      <button>Compare</button>
      <CompareModal older={cmp.older} newer={cmp.newer} agentName="Security Reviewer" onClose={onClose} />
    </ToastProvider>,
  );
  return { calls, onClose };
}

const dialog = async () => within(await screen.findByRole("dialog", { name: "Compare runs · v6 → v7" }));

describe("CompareModal metrics", () => {
  it("shows older → newer with arrows, points and no-change (AC-69)", async () => {
    open(comparison());
    const d = await dialog();
    await d.findByText("78% → 82%");
    expect(d.getByText("▲+4 pt")).toBeInTheDocument();
    expect(d.getByText("▼−2 pt")).toBeInTheDocument();
    expect(d.getByText("no change")).toBeInTheDocument();
    expect(d.getByText("$0.21 → $0.23")).toBeInTheDocument();
    expect(d.getByText("Model gpt-4.1 → gpt-4.1")).toBeInTheDocument();
    expect(d.getByText("Pass 16/20 → 17/20")).toBeInTheDocument();
    expect(d.getByText("Invalid citations 3 → 2")).toBeInTheDocument();
  });

  it("warns about different datasets and shows shared-case lines under each card (AC-70, AC-90)", async () => {
    const cmp = comparison({ dataset_differs: true });
    cmp.older.dataset_version = 3;
    cmp.newer.dataset_version = 5;
    open(cmp);
    const d = await dialog();
    expect(await d.findByText(/These runs used different case sets \(dataset v3 vs v5\)/)).toBeInTheDocument();
    expect(d.getAllByText(/On 17 shared cases/)).toHaveLength(3);
    expect(d.getByText("On 17 shared cases: 79% → 83%")).toBeInTheDocument();
  });

  it("says there are no shared cases and hides the changed list", async () => {
    open(comparison({ dataset_differs: true, shared: { cases: 0, older: metrics(0, 0, 0), newer: metrics(0, 0, 0) } }));
    const d = await dialog();
    expect((await d.findAllByText("No shared cases")).length).toBe(3);
    expect(d.queryByText(/Cases that changed/)).toBeNull();
    expect(d.queryByText("No case changed its result.")).toBeNull();
  });

  it("shows no warning or shared lines on one dataset version", async () => {
    open(comparison());
    const d = await dialog();
    await d.findByText("78% → 82%");
    expect(d.queryByText(/different case sets/)).toBeNull();
    expect(d.queryByText(/shared cases/)).toBeNull();
  });
});

describe("CompareModal changed cases (AC-91)", () => {
  it("lists every changed case with its status change", async () => {
    open(
      comparison({
        changed_cases: [
          { case_id: CASE_A, name: "ssrf-webhook", older: "passed", newer: "failed" },
          { case_id: CASE_B, name: "missing-retry-after", older: "failed", newer: "passed" },
        ],
      }),
    );
    const d = await dialog();
    expect(await d.findByText("Cases that changed (2)")).toBeInTheDocument();
    expect(d.getByText("ssrf-webhook").closest("li")).toHaveTextContent("passed → failed");
    expect(d.getByText("missing-retry-after").closest("li")).toHaveTextContent("failed → passed");
  });

  it("says that no case changed", async () => {
    open(comparison());
    expect(await (await dialog()).findByText("No case changed its result.")).toBeInTheDocument();
  });
});

describe("CompareModal prompt diff (AC-71)", () => {
  it("marks one added line with ins and prefixes it", async () => {
    open(comparison({}, ["a\nb", "a\nb\nc"]));
    const d = await dialog();
    const pre = await d.findByLabelText("System prompt diff");
    expect(pre.querySelectorAll("ins")).toHaveLength(1);
    expect(pre.querySelectorAll("del")).toHaveLength(0);
    expect(pre.querySelector("ins")).toHaveTextContent("+ c");
  });

  it("says the prompt is unchanged when both are equal", async () => {
    open(comparison());
    expect(await (await dialog()).findByText("System prompt unchanged")).toBeInTheDocument();
  });
});

describe("CompareModal errors and focus", () => {
  it("shows an error with Retry in the body when the comparison fails", async () => {
    const cmp = comparison();
    open(cmp, { "GET /eval-runs/compare": () => apiError(409, "not_comparable", "not comparable") });
    const d = await dialog();
    expect(await d.findByText("Could not compare these runs")).toBeInTheDocument();
    expect(d.getByRole("button", { name: /Retry/ })).toBeInTheDocument();
  });

  it("closes on Escape and returns the focus to Compare", async () => {
    const onCloseSpy = vi.fn();
    stubFetch({
      "GET /eval-runs/compare": () => comparison(),
      [`GET /agents/${AGENT_ID}`]: () => ({ id: AGENT_ID, name: "Security Reviewer", version: 6 }),
    });
    function Host() {
      const [on, setOn] = React.useState(false);
      return (
        <ToastProvider>
          <button onClick={() => setOn(true)}>Compare</button>
          {on && (
            <CompareModal
              older={comparison().older}
              newer={comparison().newer}
              agentName="Security Reviewer"
              onClose={() => {
                onCloseSpy();
                setOn(false);
              }}
            />
          )}
        </ToastProvider>
      );
    }
    renderEval(<Host />);
    const opener = screen.getByRole("button", { name: "Compare" });
    opener.focus();
    fireEvent.click(opener);
    await dialog();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onCloseSpy).toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });
});

describe("CompareModal Promote", () => {
  it("blocks Promote on the current version with the reason (EC-31)", async () => {
    const { calls } = open(comparison(), {}, 7);
    const d = await dialog();
    expect(await d.findByText("v7 is the current version")).toBeInTheDocument();
    const btn = d.getByRole("button", { name: "Promote v7" });
    expect(btn).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(btn);
    expect(screen.queryByRole("dialog", { name: "Promote v7?" })).toBeNull();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("asks, promotes, closes and toasts", async () => {
    const { calls, onClose } = open(
      comparison(),
      { [`POST /agents/${AGENT_ID}/versions/7/promote`]: () => ({ id: AGENT_ID, name: "Security Reviewer", version: 9 }) },
      8,
    );
    const d = await dialog();
    await waitFor(() => expect(d.getByRole("button", { name: "Promote v7" })).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(d.getByRole("button", { name: "Promote v7" }));
    const confirm = screen.getByRole("dialog", { name: "Promote v7?" });
    expect(confirm).toHaveTextContent("Make v7's configuration the current one? Skills stay as they are now.");
    fireEvent.click(within(confirm).getByRole("button", { name: "Promote" }));
    expect(await screen.findByText("Security Reviewer is now v9, with v7's configuration")).toBeInTheDocument();
    expect(onClose).toHaveBeenCalled();
    expect(calls.some((c) => c.method === "POST" && c.path === `/agents/${AGENT_ID}/versions/7/promote`)).toBe(true);
  });

  it("shows 'no longer stored' in the modal on 404, without a toast", async () => {
    const { onClose } = open(
      comparison(),
      { [`POST /agents/${AGENT_ID}/versions/7/promote`]: () => apiError(404, "not_found", "gone") },
      8,
    );
    const d = await dialog();
    await waitFor(() => expect(d.getByRole("button", { name: "Promote v7" })).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(d.getByRole("button", { name: "Promote v7" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Promote v7?" })).getByRole("button", { name: "Promote" }));
    expect(await screen.findByText("Version v7 is no longer stored.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/is now v/)).toBeNull();
  });
});
