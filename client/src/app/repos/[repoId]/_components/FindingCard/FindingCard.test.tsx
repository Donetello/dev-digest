import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import type { EvalCaseDraft, FindingRecord } from "@devdigest/shared";
import { ToastProvider } from "@/lib/toast";
import { DIFF, renderEval, stubFetch } from "@/test/eval-fixtures";
import { FindingCard } from "./FindingCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DRAFT: EvalCaseDraft = {
  finding_id: "f1",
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
    title: "Hardcoded Stripe secret key",
    source_finding_id: "f1",
  },
  existing_cases: [],
};

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A **live** Stripe key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

// Only the network is stubbed: the real CaseFromFindingDialog loads its draft from this route.
function renderWithIntl(ui: React.ReactElement) {
  stubFetch({ "GET /findings/f1/eval-case-draft": () => DRAFT });
  return renderEval(<ToastProvider>{ui}</ToastProvider>);
}

describe("FindingCard (smoke, both themes)", () => {
  (["dark", "light"] as const).forEach((theme) => {
    it(`renders severity + file:line + rationale in ${theme}`, () => {
      renderWithIntl(
        <div data-theme={theme}>
          <FindingCard f={FINDING} defaultExpanded onAction={() => {}} />
        </div>,
      );
      expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
      expect(screen.getByText("src/config.ts:11")).toBeInTheDocument();
      // category label is shown alongside the severity badge
      expect(screen.getByText("security")).toBeInTheDocument();
    });
  });

  it("an accepted finding is struck through and badged 'Accepted'", () => {
    renderWithIntl(<FindingCard f={{ ...FINDING, accepted_at: "2026-06-13T20:00:00Z" }} />);
    expect(screen.getByText("Hardcoded Stripe secret key")).toHaveStyle({ textDecoration: "line-through" });
    expect(screen.getByText("Accepted")).toBeInTheDocument();
  });

  it("a dismissed finding is not struck through, badged 'Dismissed', with a neutral left border", () => {
    const { container } = renderWithIntl(<FindingCard f={{ ...FINDING, dismissed_at: "2026-06-13T20:00:00Z" }} />);
    expect(screen.getByText("Hardcoded Stripe secret key")).not.toHaveStyle({ textDecoration: "line-through" });
    expect(screen.getByText("Dismissed")).toBeInTheDocument();
    const card = container.querySelector("[data-finding-id='f1']") as HTMLElement;
    expect(card.style.borderLeftColor).toBe("var(--border-strong)");
  });

  it("fires accept/dismiss actions", () => {
    const onAction = vi.fn();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded onAction={onAction} />);
    fireEvent.click(screen.getByText("Accept"));
    expect(onAction).toHaveBeenCalledWith("accept");
    fireEvent.click(screen.getByText("Dismiss"));
    expect(onAction).toHaveBeenCalledWith("dismiss");
  });
});

describe("FindingCard - Turn into eval case", () => {
  const turnInto = () => screen.getByRole("button", { name: "Turn into eval case" });

  it("AC-2: a pending finding is blocked, with the hint tied by aria-describedby and shown on focus and hover", () => {
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded />);
    const button = turnInto();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled(); // keeps keyboard focus, so the hint can be read
    const hint = document.getElementById(button.getAttribute("aria-describedby")!)!;
    expect(hint).toHaveTextContent("Accept or dismiss the finding first");
    expect(hint).not.toBeVisible();
    fireEvent.focus(button);
    expect(hint).toBeVisible();
    fireEvent.blur(button);
    expect(hint).not.toBeVisible();
    fireEvent.mouseEnter(button);
    expect(hint).toBeVisible();

    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("an accepted and a dismissed finding enable it, and a click opens the dialog for that finding", async () => {
    for (const decided of [{ accepted_at: "2026-06-13T20:00:00Z" }, { dismissed_at: "2026-06-13T20:00:00Z" }]) {
      renderWithIntl(<FindingCard f={{ ...FINDING, ...decided }} defaultExpanded />);
      expect(turnInto()).toHaveAttribute("aria-disabled", "false");
      expect(turnInto()).not.toHaveAttribute("aria-describedby");
      fireEvent.click(turnInto());
      expect(
        await screen.findByRole("dialog", { name: "Turn finding into eval case · Security Reviewer" }),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
    }
  });

  it("renders the dialog outside the card, so a dimmed (decided) card does not dim it", async () => {
    const { container } = renderWithIntl(
      <FindingCard f={{ ...FINDING, accepted_at: "2026-06-13T20:00:00Z" }} defaultExpanded />,
    );
    fireEvent.click(turnInto());
    expect(container.contains(await screen.findByRole("dialog"))).toBe(false);
  });
});

describe("FindingCard - chevron (NFR-6)", () => {
  const chevron = () => screen.getByRole("button", { name: "Details of Hardcoded Stripe secret key" });

  it("is a button with the finding's title and its state; one press toggles once", () => {
    renderWithIntl(<FindingCard f={FINDING} />);
    expect(chevron()).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(chevron());
    expect(chevron()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Accept" })).toBeInTheDocument();
    fireEvent.click(chevron());
    expect(chevron()).toHaveAttribute("aria-expanded", "false");
  });

  it("a press on the header still toggles", () => {
    renderWithIntl(<FindingCard f={FINDING} />);
    fireEvent.click(screen.getByText("Hardcoded Stripe secret key"));
    expect(chevron()).toHaveAttribute("aria-expanded", "true");
  });
});

describe("FindingCard - Learn (AC-49)", () => {
  const note = "Saved to memory. Reviews do not use memory yet.";
  const learnProps = (over: Partial<{ learned: boolean; pending: boolean }> = {}) => ({
    learned: false,
    pending: false,
    onLearn: vi.fn(),
    ...over,
  });

  it("has no Learn button without the prop", () => {
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded />);
    expect(screen.queryByRole("button", { name: "Learn" })).toBeNull();
  });

  it("works on an undecided finding, between Dismiss and Turn into eval case", () => {
    const learn = learnProps();
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded learn={learn} />);
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names.filter(Boolean)).toEqual(expect.arrayContaining(["Accept", "Dismiss", "Learn"]));
    expect(names.indexOf("Learn")).toBe(names.indexOf("Dismiss") + 1);
    expect(names.indexOf("Turn into eval case")).toBe(names.indexOf("Learn") + 1);
    fireEvent.click(screen.getByRole("button", { name: "Learn" }));
    expect(learn.onLearn).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(note)).toBeNull();
  });

  it("while pending shows it is busy, keeps the focus and does not call again", () => {
    const learn = learnProps({ pending: true });
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded learn={learn} />);
    const button = screen.getByRole("button", { name: "Learn" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    expect(learn.onLearn).not.toHaveBeenCalled();
  });

  it("once learned says so and does nothing on a press", () => {
    const learn = learnProps({ learned: true });
    renderWithIntl(<FindingCard f={FINDING} defaultExpanded learn={learn} />);
    const button = screen.getByRole("button", { name: "Learned" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).not.toBeDisabled();
    expect(screen.getByText(note)).toBeInTheDocument();
    fireEvent.click(button);
    expect(learn.onLearn).not.toHaveBeenCalled();
  });
});
