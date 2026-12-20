import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { toastsMutationError } from "@/lib/mutation-errors";
import { ToastProvider, notify } from "@/lib/toast";
import { ALL_MESSAGES, apiError, DIFF, evalCase, renderEval, stubFetch } from "@/test/eval-fixtures";
import { CaseEditor } from "./CaseEditor";
import { parseCaseDiff } from "../case-diff";
import { appendSkeleton, diffFileStats, parseExpectedOutput } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OWNER = { kind: "agent", id: "a1", name: "Security Reviewer" } as const;
const SAVED = evalCase({ id: "44444444-4444-4444-8444-444444444444", name: "new-case" });

function listRoute(cases = [evalCase()]) {
  return { "GET /eval-cases": () => ({ cases, dataset_version: 2 }) };
}

function setup(over: { caseId?: string; onClose?: () => void; onRun?: (id: string) => void; runBusy?: boolean } = {}) {
  const onClose = over.onClose ?? vi.fn();
  const onRun = over.onRun ?? vi.fn();
  const view = renderEval(
    <CaseEditor owner={OWNER} caseId={over.caseId} onClose={onClose} onRun={onRun} runBusy={over.runBusy ?? false} />,
  );
  return { ...view, onClose, onRun };
}

const nameInput = () => screen.getByLabelText(/^Name/) as HTMLInputElement;
const diffArea = () => screen.getByLabelText("Unified diff") as HTMLTextAreaElement;
const expectedArea = () => screen.getByLabelText("Expected output") as HTMLTextAreaElement;
const saveButton = () => screen.getByRole("button", { name: "Save" });

function fillNew(expected = "[]") {
  fireEvent.change(nameInput(), { target: { value: "new-case" } });
  fireEvent.change(diffArea(), { target: { value: DIFF } });
  fireEvent.change(expectedArea(), { target: { value: expected } });
}

describe("parseExpectedOutput", () => {
  it("reports the line of a syntax error and the first bad item", () => {
    const syntax = parseExpectedOutput('[\n  { "kind": "must_find",\n]');
    expect(syntax).toMatchObject({ ok: false, issue: { kind: "syntax" } });
    expect(parseExpectedOutput('[{"file": 1}]')).toMatchObject({
      ok: false,
      issue: { kind: "item", index: 1, field: "kind" },
    });
    expect(parseExpectedOutput("{}")).toMatchObject({ ok: false, issue: { kind: "not_array" } });
    expect(parseExpectedOutput(JSON.stringify(Array.from({ length: 51 }, () => ({}))))).toMatchObject({
      ok: false,
      issue: { kind: "too_many", max: 50 },
    });
  });

  it("appends the skeleton to a valid list only", () => {
    expect(JSON.parse(appendSkeleton("[]"))).toEqual([{ kind: "must_find", file: "", start_line: 1, end_line: 1 }]);
    expect(appendSkeleton("not json")).toBe("not json");
  });
});

describe("diffFileStats", () => {
  it("counts added and removed lines per file", () => {
    const diff = [
      "--- a/src/config.ts",
      "+++ b/src/config.ts",
      "@@ -1,2 +1,3 @@",
      " a",
      "+b",
      "+c",
      "-d",
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1,1 +1,2 @@",
      " # Title",
      "+more",
      "",
    ].join("\n");
    expect(diffFileStats(parseCaseDiff(diff))).toEqual([
      { path: "src/config.ts", added: 2, removed: 1 },
      { path: "README.md", added: 1, removed: 0 },
    ]);
  });
});

describe("CaseEditor - new case", () => {
  it("AC-16: saves a valid case owned by the agent, without a source finding", async () => {
    const calls = stubFetch({
      ...listRoute([]),
      "POST /eval-cases": () => SAVED,
    });
    const { onClose } = setup();
    expect(screen.getByRole("dialog", { name: "New eval case" })).toHaveAttribute("aria-modal", "true");
    fillNew();
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toEqual({
      owner_kind: "agent",
      owner_id: "a1",
      name: "new-case",
      input_diff: DIFF,
      pr_meta: { title: "", description: null },
      expectations: [],
    });
    expect(post.body).not.toHaveProperty("source_finding_id");
  });

  it("AC-21: an item of the wrong shape shows its error at Expected output and blocks Save", () => {
    stubFetch(listRoute([]));
    setup();
    fillNew('[{"file": 1}]');
    expect(screen.getByText(/^Item 1: kind /)).toBeInTheDocument();
    expect(screen.getByText("✕ invalid JSON")).toBeInTheDocument();
    expect(expectedArea()).toHaveAttribute("aria-invalid", "true");
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(expectedArea(), { target: { value: "[" } });
    expect(screen.getByText(/^Invalid JSON at line \d+$/)).toBeInTheDocument();
  });

  it("AC-24: Run on save starts the run of the saved case", async () => {
    stubFetch({ ...listRoute([]), "POST /eval-cases": () => SAVED });
    const { onRun } = setup();
    fillNew();
    fireEvent.click(screen.getByRole("switch", { name: "Run on save" }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(onRun).toHaveBeenCalledWith(SAVED.id));
  });

  it("an empty name stays on the form and moves focus to Name", () => {
    stubFetch(listRoute([]));
    const { onClose } = setup();
    fireEvent.change(diffArea(), { target: { value: DIFF } });
    fireEvent.click(saveButton());
    expect(screen.getByText("Enter a name (1-80 characters)")).toBeInTheDocument();
    expect(document.activeElement).toBe(nameInput());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows server errors under their field, moves focus there and sends no toast", async () => {
    const reply = vi.fn<() => Response>();
    const calls = stubFetch({ ...listRoute([]), "POST /eval-cases": () => reply() });
    // the app's error wiring: a failed mutation raises a toast unless the screen shows it in place
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
      mutationCache: new MutationCache({
        onError: (err, _vars, _ctx, mutation) => {
          if (toastsMutationError(mutation.meta)) notify.error(err instanceof Error ? err.message : "error");
        },
      }),
    });
    render(
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={ALL_MESSAGES}>
          <ToastProvider>
            <CaseEditor owner={OWNER} onClose={vi.fn()} onRun={vi.fn()} runBusy={false} />
          </ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    fillNew();

    reply.mockReturnValue(apiError(409, "name_taken"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/already has this name/)).toBeInTheDocument());
    expect(document.activeElement).toBe(nameInput());

    reply.mockReturnValue(apiError(422, "invalid_diff"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText("The diff has no changed file")).toBeInTheDocument());
    expect(document.activeElement).toBe(diffArea());

    reply.mockReturnValue(apiError(413, "payload_too_large"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText("The diff is too large (max 1 MB)")).toBeInTheDocument());

    reply.mockReturnValue(apiError(422, "expectation_out_of_diff", "x", { index: 1 }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(screen.getByText(/^Item 2: its file or lines are not in the diff/)).toBeInTheDocument());
    expect(document.activeElement).toBe(expectedArea());

    expect(calls.filter((c) => c.method === "POST")).toHaveLength(4);
    // every failed save keeps the error in place: no toast appears
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  it("Preview marks the lines of valid expectations and says why it cannot when the JSON is invalid", () => {
    stubFetch(listRoute([]));
    const { container } = setup();
    fillNew(JSON.stringify([{ kind: "must_find", file: "src/config.ts", start_line: 11, end_line: 11 }]));
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(container.ownerDocument.querySelectorAll("[data-mark]")).toHaveLength(1);
    expect(screen.queryByText("Fix the expected output to see its lines.")).toBeNull();

    fireEvent.change(expectedArea(), { target: { value: "[" } });
    expect(container.ownerDocument.querySelectorAll("[data-mark]")).toHaveLength(0);
    expect(screen.getByText("Fix the expected output to see its lines.")).toBeInTheDocument();
  });

  it("the Files tab counts the files and lists added and removed lines", () => {
    stubFetch(listRoute([]));
    setup();
    fireEvent.change(diffArea(), { target: { value: DIFF } });
    fireEvent.click(screen.getByRole("button", { name: /^Files/ }));
    expect(screen.getByRole("button", { name: "Files 1" })).toBeInTheDocument();
    expect(screen.getByText("src/config.ts")).toBeInTheDocument();
    expect(screen.getByText("+1 −0")).toBeInTheDocument();
  });
});

describe("CaseEditor - existing case", () => {
  const EXISTING = evalCase();

  async function open(cases = [EXISTING], extra: Parameters<typeof setup>[0] = {}) {
    stubFetch(listRoute(cases));
    const view = setup({ caseId: EXISTING.id, ...extra });
    await screen.findByDisplayValue(EXISTING.name);
    return view;
  }

  it("a failed read shows an error with Retry, not the gone state, and Retry refetches", async () => {
    let fail = true;
    stubFetch({
      "GET /eval-cases": () =>
        fail ? apiError(500, "internal", "boom") : { cases: [EXISTING], dataset_version: 2 },
    });
    setup({ caseId: EXISTING.id });
    expect(await screen.findByText("The case could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("This case no longer exists.")).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByDisplayValue(EXISTING.name);
    expect(screen.queryByText("The case could not be loaded.")).toBeNull();
  });

  it("a case missing from the list shows the gone state, not the error", async () => {
    stubFetch(listRoute([]));
    setup({ caseId: EXISTING.id });
    expect(await screen.findByText("This case no longer exists.")).toBeInTheDocument();
    expect(screen.queryByText("The case could not be loaded.")).toBeNull();
  });

  it("a not-found answer shows the gone state, not the error", async () => {
    stubFetch({ "GET /eval-cases": () => apiError(404, "not_found") });
    setup({ caseId: EXISTING.id });
    expect(await screen.findByText("This case no longer exists.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("AC-25: editing the name blocks Run case with the hint", async () => {
    const { onRun } = await open();
    const run = screen.getByRole("button", { name: "Run case" });
    expect(run).toHaveAttribute("aria-disabled", "false");
    fireEvent.change(nameInput(), { target: { value: "renamed" } });
    expect(run).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Save the case to run it")).toBeInTheDocument();
    fireEvent.click(run);
    expect(onRun).not.toHaveBeenCalled();
  });

  it("runs the saved case when nothing is edited and shows Running while it runs", async () => {
    const { onRun, rerenderEval } = await open();
    fireEvent.click(screen.getByRole("button", { name: "Run case" }));
    expect(onRun).toHaveBeenCalledWith(EXISTING.id);
    rerenderEval(<CaseEditor owner={OWNER} caseId={EXISTING.id} onClose={() => {}} onRun={onRun} runBusy />);
    const busy = screen.getByRole("button", { name: "Running…" });
    expect(busy).toHaveAttribute("aria-disabled", "true");
  });

  it("AC-26: the Last run panel shows the stored result, stale and never-run states", async () => {
    const result = (over: object) => ({ ...EXISTING.last_result, ...over });
    const passed = evalCase({
      last_result: result({ status: "passed", expected: 1, got: 1, duration_ms: 1800, cost_usd: 0.02 }),
    });
    const view = await open([passed]);
    expect(screen.getByText("Last run passed · expected 1 finding, got 1 · 1.8s · $0.02")).toBeInTheDocument();
    view.unmount();
    cleanup();

    const stale = evalCase({ last_result: result({ status: "stale" }) });
    const v2 = await open([stale]);
    expect(screen.getByText("Not run since the last edit")).toBeInTheDocument();
    v2.unmount();
    cleanup();

    await open([EXISTING]);
    expect(screen.getByText("Never run")).toBeInTheDocument();
  });

  it("shows the errored run with its error and the source", async () => {
    const errored = evalCase({
      source: { kind: "finding", repo: "acme/web", pr_number: 12, available: true },
      last_result: { ...EXISTING.last_result, status: "error", error: "timeout" },
    });
    await open([errored]);
    expect(screen.getByText("Last run errored: timeout")).toBeInTheDocument();
    expect(screen.getByText("Source: finding in acme/web#12")).toBeInTheDocument();
  });

  it("starts from the stored expectations as JSON", async () => {
    await open();
    expect(JSON.parse(expectedArea().value)).toEqual(EXISTING.expectations);
    expect(screen.getByText("✓ valid JSON")).toBeInTheDocument();
  });

  it("Escape with unsaved changes asks before discarding", async () => {
    const { onClose } = await open();
    fireEvent.change(nameInput(), { target: { value: "renamed" } });
    fireEvent.keyDown(document, { key: "Escape" });
    const ask = screen.getByRole("dialog", { name: "Discard changes to this case?" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("dialog", { name: "Discard changes to this case?" })).toBeNull();
    expect(nameInput().value).toBe("renamed");

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Escape on a clean editor closes it and focus returns to the opener", async () => {
    stubFetch(listRoute());
    function Host() {
      const [open, setOpen] = React.useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Edit stripe-key-leak</button>
          {open && <CaseEditor owner={OWNER} caseId={EXISTING.id} onClose={() => setOpen(false)} onRun={() => {}} runBusy={false} />}
        </>
      );
    }
    renderEval(<Host />);
    const opener = screen.getByRole("button", { name: "Edit stripe-key-leak" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByDisplayValue(EXISTING.name);
    expect(screen.getByRole("dialog", { name: "Eval case · stripe-key-leak" })).toBeInTheDocument();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("updates an existing case with PUT", async () => {
    const calls = stubFetch({ ...listRoute(), [`PUT /eval-cases/${EXISTING.id}`]: () => ({ ...EXISTING, name: "renamed" }) });
    const { onClose } = setup({ caseId: EXISTING.id });
    await screen.findByDisplayValue(EXISTING.name);
    fireEvent.change(nameInput(), { target: { value: "renamed" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.body).toMatchObject({ name: "renamed", input_diff: EXISTING.input_diff });
    expect(put.body).not.toHaveProperty("owner_id");
  });
});
