import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";

afterEach(() => {
  cleanup();
  mutate.mockClear();
});

const finding = (id: string, title: string): FindingRecord => ({
  id,
  severity: "CRITICAL",
  category: "security",
  title,
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "r",
  suggestion: null,
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
});

/** Two open review runs on one PR page = two mounted panels. */
function renderTwoPanels() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <FindingsPanel findings={[finding("a1", "First run finding")]} prId="pr1" />
      <FindingsPanel findings={[finding("b1", "Second run finding")]} prId="pr1" />
    </NextIntlClientProvider>,
  );
}

describe("FindingsPanel keyboard shortcuts", () => {
  it("'a' acts on one panel only, not on every open run", () => {
    renderTwoPanels();
    fireEvent.keyDown(window, { key: "a" });
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({ findingId: "a1", action: "accept", prId: "pr1" });
  });

  it("the panel the user last interacted with receives the shortcut", () => {
    renderTwoPanels();
    fireEvent.pointerDown(screen.getByText("Second run finding"));
    fireEvent.keyDown(window, { key: "d" });
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({ findingId: "b1", action: "dismiss", prId: "pr1" });
  });

  it("when the active panel unmounts (run collapsed), the remaining one takes the shortcuts", () => {
    const wrap = (showFirst: boolean) => (
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        {showFirst && <FindingsPanel findings={[finding("a1", "First run finding")]} prId="pr1" />}
        <FindingsPanel findings={[finding("b1", "Second run finding")]} prId="pr1" />
      </NextIntlClientProvider>
    );
    const view = render(wrap(true));
    view.rerender(wrap(false));
    fireEvent.keyDown(window, { key: "a" });
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate).toHaveBeenCalledWith({ findingId: "b1", action: "accept", prId: "pr1" });
  });

  it("ignores browser chords such as Ctrl+A / Cmd+D / Alt+A", () => {
    renderTwoPanels();
    fireEvent.keyDown(window, { key: "a", ctrlKey: true });
    fireEvent.keyDown(window, { key: "d", metaKey: true });
    fireEvent.keyDown(window, { key: "a", altKey: true });
    expect(mutate).not.toHaveBeenCalled();
  });
});
