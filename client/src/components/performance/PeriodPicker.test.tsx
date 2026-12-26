import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../messages/en/agentPerformance.json";
import type { Period } from "@/lib/period";
import { PeriodPicker } from "./PeriodPicker";

afterEach(cleanup);

function setup(period: Period) {
  const onChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ agentPerformance: messages }}>
      <PeriodPicker period={period} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return onChange;
}

describe("PeriodPicker", () => {
  it("offers 1 day, 30 days and custom, and marks the current one", () => {
    const onChange = setup({ kind: "30d" });
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "1 day" }));
    expect(onChange).toHaveBeenCalledWith({ kind: "1d" });
  });

  it("applies chosen days only on Apply, and not a reversed range", () => {
    const onChange = setup({ kind: "30d" });
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-09" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-01" } });
    expect(screen.getByRole("alert")).toHaveTextContent(messages.period.invalid);
    fireEvent.submit(screen.getByLabelText("To").closest("form")!);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onChange).toHaveBeenCalledWith({ kind: "custom", from: "2026-12-09", to: "2026-12-10" });
  });
});
