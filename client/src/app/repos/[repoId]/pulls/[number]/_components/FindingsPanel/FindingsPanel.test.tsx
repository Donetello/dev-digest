import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";
import {
  DEFAULT_FINDINGS_FILTER,
  categoriesOf,
  countBySeverity,
  severityCounts,
  toggleSeverity,
  visibleFindings,
} from "./helpers";

afterEach(cleanup);

const BASE: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded secret",
  file: "src/config.ts",
  start_line: 11,
  end_line: 11,
  rationale: "A secret is committed.",
  suggestion: null,
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

const mk = (
  id: string,
  severity: FindingRecord["severity"],
  confidence = 0.9,
  category: FindingRecord["category"] = "security",
): FindingRecord => ({ ...BASE, id, severity, title: `finding ${id}`, confidence, category });

const MIXED: FindingRecord[] = [
  mk("s1", "SUGGESTION", 0.9, "style"),
  mk("c1", "CRITICAL"),
  mk("w1", "WARNING", 0.9, "perf"),
  mk("w2", "WARNING", 0.3, "bug"),
];

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingsPanel — plain list of one run", () => {
  it("renders the finding cards, most severe first, without its own filter bar", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    const titles = screen.getAllByText(/^finding /).map((el) => el.textContent);
    expect(titles).toEqual(["finding c1", "finding w1", "finding w2", "finding s1"]);
    expect(screen.queryByText("Hide low confidence")).not.toBeInTheDocument();
  });

  it("applies the tab's shared filter", () => {
    renderWithIntl(
      <FindingsPanel
        findings={MIXED}
        prId="pr1"
        filter={{ ...DEFAULT_FINDINGS_FILTER, severities: ["WARNING"], hideLow: true }}
      />,
    );
    expect(screen.getAllByText(/^finding /).map((el) => el.textContent)).toEqual(["finding w1"]);
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

describe("filter helpers", () => {
  it("counts per level, zero for missing levels", () => {
    expect(countBySeverity(MIXED)).toEqual({ CRITICAL: 1, WARNING: 2, SUGGESTION: 1 });
    expect(countBySeverity([])).toEqual({ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 });
  });

  it("chip counts follow hide-low-confidence and the category, not the severity set", () => {
    const f = { ...DEFAULT_FINDINGS_FILTER, severities: [] as const, hideLow: true };
    expect(severityCounts(MIXED, f)).toEqual({ CRITICAL: 1, WARNING: 1, SUGGESTION: 1 });
    expect(severityCounts(MIXED, { ...f, category: "perf" })).toEqual({ CRITICAL: 0, WARNING: 1, SUGGESTION: 0 });
  });

  it("severities are a multi-select set kept in display order", () => {
    expect(toggleSeverity(["CRITICAL", "WARNING", "SUGGESTION"], "WARNING")).toEqual(["CRITICAL", "SUGGESTION"]);
    expect(toggleSeverity(["SUGGESTION"], "CRITICAL")).toEqual(["CRITICAL", "SUGGESTION"]);
  });

  it("combines severities, category and confidence", () => {
    const all = DEFAULT_FINDINGS_FILTER;
    expect(visibleFindings(MIXED, { ...all, severities: ["CRITICAL", "SUGGESTION"] }).map((f) => f.id)).toEqual([
      "c1",
      "s1",
    ]);
    expect(visibleFindings(MIXED, { ...all, category: "bug" }).map((f) => f.id)).toEqual(["w2"]);
    expect(visibleFindings(MIXED, { ...all, category: "bug", hideLow: true })).toEqual([]);
    expect(visibleFindings(MIXED, { ...all, severities: [] })).toEqual([]);
  });

  it("lists the distinct categories of the findings", () => {
    expect(categoriesOf(MIXED)).toEqual(["bug", "perf", "security", "style"]);
  });
});
