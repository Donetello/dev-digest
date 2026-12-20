import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import type { EvalCaseDraft } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { apiError, DIFF, evalCase, renderEval, stubFetch, type Route } from "@/test/eval-fixtures";
import { CaseFromFindingDialog } from "./CaseFromFindingDialog";
import { kebabName } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FINDING_ID = "55555555-5555-4555-8555-555555555555";

const DRAFT: EvalCaseDraft = {
  finding_id: FINDING_ID,
  agent: { id: "a1", name: "Security Reviewer" },
  repo: "acme/web",
  pr_number: 12,
  pr_title: "Add Stripe",
  pr_description: "Wire up payments.",
  input_diff: DIFF,
  expectation: {
    kind: "must_find",
    file: "src/config.ts",
    start_line: 11,
    end_line: 11,
    severity: "CRITICAL",
    category: "security",
    title: "Hardcoded Stripe key",
    source_finding_id: FINDING_ID,
  },
  existing_cases: [],
};

function open(routes: Record<string, Route>, onClose = vi.fn()) {
  const calls = stubFetch(routes);
  const view = renderEval(
    <ToastProvider>
      <CaseFromFindingDialog findingId={FINDING_ID} onClose={onClose} />
    </ToastProvider>,
  );
  return { calls, onClose, ...view };
}

const draftRoute = (draft: EvalCaseDraft = DRAFT) => ({
  [`GET /findings/${FINDING_ID}/eval-case-draft`]: () => draft,
});
const saveButton = () => screen.getByRole("button", { name: "Save case" });
const nameInput = () => screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
const marked = () =>
  [...document.querySelectorAll<HTMLElement>("[data-mark]")].map((r) => `${r.getAttribute("data-new-no")}:${r.getAttribute("data-mark")}`);

describe("kebabName", () => {
  it("makes a lower-case dashed name cut at 60 characters", () => {
    expect(kebabName("Hardcoded Stripe key")).toBe("hardcoded-stripe-key");
    expect(kebabName("  SQL injection in `query()`!  ")).toBe("sql-injection-in-query");
    expect(kebabName("a".repeat(70))).toHaveLength(60);
    expect(kebabName(`${"word ".repeat(11)}end`).endsWith("-")).toBe(false);
  });
});

describe("CaseFromFindingDialog", () => {
  it("shows a loading skeleton with 'Preparing the case…' and a blocked Save", () => {
    open(draftRoute());
    expect(screen.getByText("Preparing the case…")).toBeInTheDocument();
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
  });

  it("AC-3: an accepted finding becomes a must_find case with its file, lines, severity, category and title", async () => {
    const { calls, onClose } = open({
      ...draftRoute(),
      "POST /eval-cases": () => evalCase({ name: "hardcoded-stripe-key" }),
    });
    await screen.findByRole("dialog", { name: "Turn finding into eval case · Security Reviewer" });
    await screen.findByText("src/config.ts");
    expect((screen.getByRole("combobox", { name: "Kind" }) as HTMLSelectElement).value).toBe("must_find");
    expect(screen.getByText("The agent must report a finding on these lines.")).toBeInTheDocument();
    expect(screen.getByText("CRITICAL")).toBeInTheDocument();
    expect(screen.getByText("security")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded Stripe key", { selector: "span:not([class])" })).toBeInTheDocument();
    expect(nameInput().value).toBe("hardcoded-stripe-key");

    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.find((c) => c.method === "POST")).toMatchObject({
      path: "/eval-cases",
      body: {
        owner_kind: "agent",
        owner_id: "a1",
        name: "hardcoded-stripe-key",
        input_diff: DIFF,
        pr_meta: { title: "Add Stripe", description: "Wire up payments." },
        source_finding_id: FINDING_ID,
        expectations: [
          {
            kind: "must_find",
            file: "src/config.ts",
            start_line: 11,
            end_line: 11,
            severity: "CRITICAL",
            category: "security",
            title: "Hardcoded Stripe key",
            source_finding_id: FINDING_ID,
          },
        ],
      },
    });
    // the toast names the case and links to the agent's Evals tab
    expect(await screen.findByText("Saved to eval case hardcoded-stripe-key")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open case" })).toHaveAttribute("href", "/agents/a1?tab=evals");
  });

  it("AC-4: a dismissed finding is a must_not_flag case with its own help line", async () => {
    open(draftRoute({ ...DRAFT, expectation: { ...DRAFT.expectation, kind: "must_not_flag" } }));
    await screen.findByText("src/config.ts");
    expect((screen.getByRole("combobox", { name: "Kind" }) as HTMLSelectElement).value).toBe("must_not_flag");
    expect(screen.getByText("The agent must not flag these lines.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Kind" }), { target: { value: "must_find" } });
    expect(screen.getByText("The agent must report a finding on these lines.")).toBeInTheDocument();
  });

  it("AC-5: a PR without a stored diff says so and blocks Save", async () => {
    const { calls, onClose } = open({ [`GET /findings/${FINDING_ID}/eval-case-draft`]: () => apiError(422, "no_diff") });
    await screen.findByText(/^This PR has no stored diff\. Open the PR page once/);
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(saveButton());
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Saved to eval case/)).toBeNull();
  });

  it("AC-5: a deleted agent says so and blocks Save", async () => {
    const { calls } = open({ [`GET /findings/${FINDING_ID}/eval-case-draft`]: () => apiError(409, "agent_missing") });
    await screen.findByText(/^The agent that produced this finding was deleted\./);
    expect(saveButton()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(saveButton());
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("AC-5: 'Add to existing case' is offered only when the agent has cases", async () => {
    const first = open(draftRoute());
    await screen.findByText("src/config.ts");
    expect(screen.queryByRole("radio", { name: "Add to existing case" })).toBeNull();
    first.unmount();
    cleanup();

    open(draftRoute({ ...DRAFT, existing_cases: [evalCase()] }));
    expect(await screen.findByRole("radio", { name: "Add to existing case" })).toBeInTheDocument();
  });

  it("adds the expectation to an existing case, which keeps its own diff", async () => {
    const existing = evalCase({ id: "66666666-6666-4666-8666-666666666666", name: "stripe-key-leak", updated_at: "2026-05-29T09:00:00Z" });
    const { calls, onClose } = open({
      ...draftRoute({ ...DRAFT, existing_cases: [existing] }),
      [`POST /eval-cases/${existing.id}/expectations`]: () => existing,
    });
    fireEvent.click(await screen.findByRole("radio", { name: "Add to existing case" }));
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    expect(screen.getByText(/^The case keeps its own diff from \d{4}-\d{2}-\d{2}$/)).toBeInTheDocument();
    fireEvent.click(saveButton());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.path).toBe(`/eval-cases/${existing.id}/expectations`);
    expect(post.body).toMatchObject({ kind: "must_find", file: "src/config.ts", start_line: 11, source_finding_id: FINDING_ID });
    expect(await screen.findByText("Saved to eval case stripe-key-leak")).toBeInTheDocument();
  });

  it("name_taken shows under Name, moves focus there and does not close or toast", async () => {
    const { onClose } = open({ ...draftRoute(), "POST /eval-cases": () => apiError(409, "name_taken") });
    await screen.findByText("src/config.ts");
    fireEvent.click(saveButton());
    await screen.findByText("Another case of this agent already has this name");
    expect(document.activeElement).toBe(nameInput());
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByText(/^Saved to eval case/)).toBeNull();
  });

  it("an expectation outside the diff shows under the lines and moves focus to them", async () => {
    open({ ...draftRoute(), "POST /eval-cases": () => apiError(422, "expectation_out_of_diff") });
    await screen.findByText("src/config.ts");
    fireEvent.click(saveButton());
    await screen.findByText("These lines are not in the case's diff");
    expect(document.activeElement).toBe(screen.getByRole("spinbutton", { name: "Start line" }));
  });

  it("an empty name is refused on the form", async () => {
    const { calls } = open(draftRoute());
    await screen.findByText("src/config.ts");
    fireEvent.change(nameInput(), { target: { value: "  " } });
    fireEvent.click(saveButton());
    expect(screen.getByText("Enter a name (1-80 characters)")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("AC-92: the preview marks the expectation's lines and moves the marks when the lines change", async () => {
    const { calls } = open({ ...draftRoute(), "POST /eval-cases": () => evalCase() });
    await screen.findByText("src/config.ts");
    expect(marked()).toEqual(["11:find"]);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Start line" }), { target: { value: "10" } });
    expect(marked()).toEqual(["10:find", "11:find"]);
    fireEvent.change(screen.getByRole("spinbutton", { name: "End line" }), { target: { value: "10" } });
    expect(marked()).toEqual(["10:find"]);
    fireEvent.click(saveButton());
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({
      expectations: [{ start_line: 10, end_line: 10 }],
    });
  });

  it("Escape stores nothing and focus returns to the button that opened the dialog", async () => {
    const calls = stubFetch(draftRoute());
    function Host() {
      const [shown, setShown] = React.useState(false);
      return (
        <ToastProvider>
          <button onClick={() => setShown(true)}>Turn into eval case</button>
          {shown && <CaseFromFindingDialog findingId={FINDING_ID} onClose={() => setShown(false)} />}
        </ToastProvider>
      );
    }
    renderEval(<Host />);
    const opener = screen.getByRole("button", { name: "Turn into eval case" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByText("src/config.ts");
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
    expect(calls.some((c) => c.method !== "GET")).toBe(false);
  });
});
