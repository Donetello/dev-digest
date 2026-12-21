import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../messages/en/eval.json";
import { evalRun } from "@/test/eval-fixtures";
import { MetricTrend } from "./MetricTrend";

afterEach(cleanup);

const R = (n: number, over = {}) =>
  evalRun({ id: `1111111${n}-1111-4111-8111-111111111111`, started_at: `2026-05-2${n}T09:00:00Z`, ...over });

function renderTrend(runs: ReturnType<typeof evalRun>[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <MetricTrend runs={runs} />
    </NextIntlClientProvider>,
  );
}

describe("MetricTrend", () => {
  it("labels the dataset boundary and lists the three series in the legend (AC-65)", () => {
    renderTrend([R(1, { dataset_version: 3 }), R(2, { dataset_version: 3 }), R(3, { dataset_version: 5 })]);
    expect(screen.getAllByText("dataset v5")).toHaveLength(1);
    expect(screen.queryByText("dataset v3")).toBeNull();
    const legend = screen.getByRole("list", { name: /Metric trend/ });
    for (const name of ["Recall", "Precision", "Citation accuracy"]) expect(within(legend).getByText(name)).toBeInTheDocument();
  });

  it("shows the details of a run when its point takes focus, and hides them on Escape", () => {
    renderTrend([R(1), R(2, { model: "gpt-4.1-mini", agent_version: 9, dataset_version: 7, cost_usd: 0.31, trials: 3, recall: 0.8 })]);
    const points = screen.getAllByRole("img", { name: /^Run / });
    expect(points).toHaveLength(2);
    expect(screen.queryByText("gpt-4.1-mini")).toBeNull();
    fireEvent.focus(points[1]!);
    expect(screen.getByText("gpt-4.1-mini")).toBeInTheDocument();
    expect(screen.getByText("v9")).toBeInTheDocument();
    expect(screen.getByText("$0.31")).toBeInTheDocument();
    expect(screen.getByText("80%")).toBeInTheDocument();
    fireEvent.keyDown(points[1]!, { key: "Escape" });
    expect(screen.queryByText("gpt-4.1-mini")).toBeNull();
  });

  it("shows an empty text without done runs", () => {
    renderTrend([R(1, { status: "failed" })]);
    expect(screen.getByText("No finished runs in this period.")).toBeInTheDocument();
  });
});
