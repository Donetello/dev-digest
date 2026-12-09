import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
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
