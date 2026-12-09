/**
 * PRRow — the Cost cell shows the total cost of all agent runs of the PR.
 * Unknown/never-reviewed → an em-dash.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrMeta } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/prReview.json";
import commonMessages from "../../../../../../../messages/en/common.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import { PRRow } from "./PRRow";

afterEach(cleanup);

function pr(o: Partial<PrMeta>): PrMeta {
  return {
    id: "pr-1",
    number: 482,
    title: "Add rate limiting to public API endpoints",
    author: "marisa.koch",
    branch: "feat/rate-limit",
    base: "main",
    head_sha: "a1b2c3d4",
    additions: 247,
    deletions: 38,
    files_count: 9,
    status: "needs_review",
    opened_at: "2026-06-01T00:00:00Z",
    updated_at: "2026-06-01T03:00:00Z",
    score: 61,
    cost_usd: null,
    ...o,
  };
}

function renderRow(p: PrMeta) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages, common: commonMessages }}>
      <PRRow pr={p} repoId="repo-1" />
    </NextIntlClientProvider>,
  );
}

describe("PRRow — Updated cell", () => {
  it('shows the age as "3h ago"', () => {
    renderRow(pr({ updated_at: new Date(Date.now() - 3 * 3_600_000).toISOString() }));
    expect(screen.getByText("3h ago")).toBeInTheDocument();
  });

  it("shows an em-dash without an update date", () => {
    renderRow(pr({ updated_at: null, cost_usd: 0.01 }));
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("PRRow — Cost cell", () => {
  it("shows the PR's total run cost with a tooltip", () => {
    renderRow(pr({ cost_usd: 0.014 }));
    expect(screen.getByText("$0.014")).toHaveAttribute("title", "Total cost of all agent runs on this PR");
  });

  it("shows an em-dash when the cost is unknown", () => {
    renderRow(pr({ cost_usd: null }));
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/^\$/)).not.toBeInTheDocument();
  });

  it("treats a missing field (older API) like null", () => {
    const { cost_usd: _omit, ...legacy } = pr({});
    renderRow(legacy);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
