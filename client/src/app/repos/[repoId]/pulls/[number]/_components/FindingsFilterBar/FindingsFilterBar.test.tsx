/**
 * FindingsFilterBar — severity chips are a multi-select set (all on by default) with counts,
 * an "All categories" dropdown lists the findings' categories, plus "Hide low confidence".
 */
import React from "react";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";
import { FindingsFilterBar } from "./FindingsFilterBar";
import { DEFAULT_FINDINGS_FILTER, type FindingsFilter } from "../FindingsPanel/helpers";

afterEach(cleanup);

const mk = (id: string, severity: FindingRecord["severity"], category: string, confidence = 0.9) =>
  ({ id, severity, category, confidence, title: id }) as FindingRecord;

const FINDINGS = [mk("c1", "CRITICAL", "security"), mk("w1", "WARNING", "perf"), mk("w2", "WARNING", "bug", 0.2)];

let last: FindingsFilter = DEFAULT_FINDINGS_FILTER;
function Harness() {
  const [filter, setFilter] = React.useState<FindingsFilter>(DEFAULT_FINDINGS_FILTER);
  last = filter;
  return <FindingsFilterBar findings={FINDINGS} filter={filter} onChange={setFilter} />;
}

function renderBar() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <Harness />
    </NextIntlClientProvider>,
  );
}

const chip = (label: string) => screen.getByText(label).closest("button") as HTMLElement;

describe("FindingsFilterBar", () => {
  it("shows every severity on by default with its count", () => {
    renderBar();
    expect(chip("Critical")).toHaveTextContent("Critical1");
    expect(chip("Warning")).toHaveTextContent("Warning2");
    expect(chip("Suggestion")).toHaveTextContent("Suggestion0");
    expect(last.severities).toEqual(["CRITICAL", "WARNING", "SUGGESTION"]);
  });

  it("toggles severities independently (any combination)", () => {
    renderBar();
    fireEvent.click(chip("Warning"));
    expect(last.severities).toEqual(["CRITICAL", "SUGGESTION"]);
    fireEvent.click(chip("Critical"));
    expect(last.severities).toEqual(["SUGGESTION"]);
    fireEvent.click(chip("Warning"));
    expect(last.severities).toEqual(["WARNING", "SUGGESTION"]);
  });

  it("exposes each severity chip's on/off state and names the low-confidence switch", () => {
    renderBar();
    expect(chip("Critical")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(chip("Critical"));
    expect(chip("Critical")).toHaveAttribute("aria-pressed", "false");
    expect(chip("Warning")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("switch", { name: "Hide low confidence" })).toBeInTheDocument();
  });

  it("filters by one category from the findings, and back to all", () => {
    renderBar();
    fireEvent.click(screen.getByText("All categories"));
    expect(screen.getByText("perf")).toBeInTheDocument();
    expect(screen.getByText("bug")).toBeInTheDocument();
    fireEvent.click(screen.getByText("perf"));
    expect(last.category).toBe("perf");
    expect(chip("Warning")).toHaveTextContent("Warning1");
    expect(chip("Critical")).toHaveTextContent("Critical0");
    fireEvent.click(screen.getByText("perf")); // the trigger now reads the category
    fireEvent.click(screen.getByText("All categories"));
    expect(last.category).toBeNull();
  });

  it("hide low confidence lowers the counts", () => {
    renderBar();
    fireEvent.click(screen.getByRole("switch"));
    expect(last.hideLow).toBe(true);
    expect(chip("Warning")).toHaveTextContent("Warning1");
  });
});
