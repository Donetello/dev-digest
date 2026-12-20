import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

// The dialog has its own test; here it only has to open for the right finding.
vi.mock("../CaseFromFindingDialog/CaseFromFindingDialog", () => ({
  CaseFromFindingDialog: ({ findingId, onClose }: { findingId: string; onClose: () => void }) => (
    <div role="dialog" aria-label="eval case dialog">
      <span>{`finding ${findingId}`}</span>
      <button onClick={onClose}>close eval dialog</button>
    </div>
  ),
}));
import { FindingCard } from "./FindingCard";

afterEach(cleanup);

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

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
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

  it("an accepted and a dismissed finding enable it, and a click opens the dialog for that finding", () => {
    for (const decided of [{ accepted_at: "2026-06-13T20:00:00Z" }, { dismissed_at: "2026-06-13T20:00:00Z" }]) {
      renderWithIntl(<FindingCard f={{ ...FINDING, ...decided }} defaultExpanded />);
      expect(turnInto()).toHaveAttribute("aria-disabled", "false");
      expect(turnInto()).not.toHaveAttribute("aria-describedby");
      fireEvent.click(turnInto());
      expect(screen.getByRole("dialog", { name: "eval case dialog" })).toHaveTextContent("finding f1");
      fireEvent.click(screen.getByRole("button", { name: "close eval dialog" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      cleanup();
    }
  });

  it("renders the dialog outside the card, so a dimmed (decided) card does not dim it", () => {
    const { container } = renderWithIntl(
      <FindingCard f={{ ...FINDING, accepted_at: "2026-06-13T20:00:00Z" }} defaultExpanded />,
    );
    fireEvent.click(turnInto());
    expect(container.contains(screen.getByRole("dialog"))).toBe(false);
  });
});
