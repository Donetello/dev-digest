import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import prReview from "../../../../../../../../messages/en/prReview.json";
import { OverviewTab } from "./OverviewTab";

afterEach(cleanup);

const renderTab = (prBody: string | null) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <OverviewTab prBody={prBody} />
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
});
