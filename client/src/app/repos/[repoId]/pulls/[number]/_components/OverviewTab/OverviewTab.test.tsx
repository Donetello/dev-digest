import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { OverviewTab } from "./OverviewTab";

afterEach(cleanup);

const renderTab = (prBody: string | null, intent?: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <OverviewTab prBody={prBody} intent={intent} />
    </NextIntlClientProvider>,
  );

describe("OverviewTab", () => {
  it("shows the PR description", () => {
    renderTab("Adds a token-bucket limiter.");
    expect(screen.getByText("Adds a token-bucket limiter.")).toBeInTheDocument();
  });

  it("shows an empty state for an empty description instead of nothing", () => {
    renderTab("   ");
    expect(screen.getByText("No description")).toBeInTheDocument();
    expect(screen.getByText("The author didn't add a description to this pull request.")).toBeInTheDocument();
  });

  it("renders the intent slot above the description", () => {
    renderTab("Adds a token-bucket limiter.", <div>intent slot</div>);
    const slot = screen.getByText("intent slot");
    const description = screen.getByText("Adds a token-bucket limiter.");
    expect(slot.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lays the intent and the description out as two cards of one grid", () => {
    renderTab("Adds a token-bucket limiter.", <div>intent slot</div>);
    const grid = screen.getByTestId("overview-grid");
    expect(grid).toContainElement(screen.getByText("intent slot"));
    expect(grid).toContainElement(screen.getByText("Adds a token-bucket limiter."));
    expect(grid).toContainElement(screen.getByText("Description"));
  });

  it("renders the blast slot after the description, on its own full-width row", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview }}>
        <OverviewTab prBody="Adds a token-bucket limiter." intent={<div>intent slot</div>} blast={<div>blast slot</div>} />
      </NextIntlClientProvider>,
    );
    const wrapper = screen.getByTestId("overview-blast");
    expect(screen.getByTestId("overview-grid")).toContainElement(wrapper);
    expect(wrapper).toContainElement(screen.getByText("blast slot"));
    expect(wrapper).toHaveStyle({ gridColumn: "1 / -1" });
    const description = screen.getByText("Adds a token-bucket limiter.");
    expect(description.compareDocumentPosition(wrapper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the brief on its own full-width row above the three cards (AC-4)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview }}>
        <OverviewTab
          prBody="Adds a token-bucket limiter."
          brief={<div>brief slot</div>}
          intent={<div>intent slot</div>}
          blast={<div>blast slot</div>}
        />
      </NextIntlClientProvider>,
    );
    const wrapper = screen.getByTestId("overview-brief");
    expect(wrapper).toContainElement(screen.getByText("brief slot"));
    expect(wrapper).toHaveStyle({ gridColumn: "1 / -1" });
    for (const text of ["intent slot", "Adds a token-bucket limiter.", "blast slot"]) {
      expect(wrapper.compareDocumentPosition(screen.getByText(text)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("without a brief the three cards are as before", () => {
    renderTab("Adds a token-bucket limiter.", <div>intent slot</div>);
    expect(screen.queryByTestId("overview-brief")).not.toBeInTheDocument();
  });

  it("renders no blast row without the slot", () => {
    renderTab("Adds a token-bucket limiter.", <div>intent slot</div>);
    expect(screen.queryByTestId("overview-blast")).not.toBeInTheDocument();
  });

  it("renders the intent slot even when the PR has no description", () => {
    renderTab("", <div>intent slot</div>);
    expect(screen.getByText("intent slot")).toBeInTheDocument();
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});
