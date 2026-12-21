import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../messages/en/eval.json";
import { evalRun } from "@/test/eval-fixtures";
import { MetricCards } from "./MetricCards";

afterEach(cleanup);

function renderCards(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}
const card = (c: HTMLElement, metric: string) => within(c.querySelector<HTMLElement>(`[data-metric="${metric}"]`)!);

describe("MetricCards (AC-59)", () => {
  it("shows whole percents and the change in points against the previous run", () => {
    const { container } = renderCards(
      <MetricCards
        latest={evalRun({ recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, cases_passed: 17, cases_total: 20 })}
        previous={evalRun({ recall: 0.78, precision: 0.93, grounding_pass_rate: 0.95 })}
      />,
    );
    expect(card(container, "recall").getByText("82%")).toBeInTheDocument();
    expect(card(container, "recall").getByText("↑4 pt")).toBeInTheDocument();
    expect(card(container, "precision").getByText("↓2 pt")).toBeInTheDocument();
    expect(card(container, "grounding_pass_rate").getByText("no change")).toBeInTheDocument();
    expect(screen.getByText("Citation accuracy")).toBeInTheDocument();
    expect(card(container, "cases_passed").getByText("17/20")).toBeInTheDocument();
  });

  it("shows no delta without a previous run", () => {
    renderCards(<MetricCards latest={evalRun()} previous={null} />);
    expect(screen.queryByText(/pt$/)).toBeNull();
    expect(screen.queryByText(/[↑↓]/)).toBeNull();
  });

  it("shows a dash for an unknown value and for no run, never 0", () => {
    const { container, rerender } = renderCards(
      <MetricCards latest={evalRun({ recall: null })} previous={evalRun({ recall: 0.5 })} />,
    );
    expect(card(container, "recall").getByText("—")).toBeInTheDocument();
    expect(card(container, "recall").queryByText(/pt/)).toBeNull();
    rerender(
      <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
        <MetricCards latest={null} previous={null} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByText("—")).toHaveLength(4);
    expect(screen.queryByText("0%")).toBeNull();
  });
});
