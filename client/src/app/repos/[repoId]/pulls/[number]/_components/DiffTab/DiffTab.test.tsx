/**
 * DiffTab — Smart order by default (groups, counters, finding cards under the line, Accept), Original order,
 * and the fallbacks (review not run yet, smart-diff does not cover pr.files). Real QueryClient; fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord, PrFile, SmartDiffResponse } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { DiffTab } from "./DiffTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FILES: PrFile[] = [
  { path: "pnpm-lock.yaml", additions: 1, deletions: 0, patch: "@@ -0,0 +1,1 @@\n+lockfile-line" },
  { path: "src/app.ts", additions: 3, deletions: 0, patch: "@@ -0,0 +1,3 @@\n+first\n+second\n+third" },
];

const FINDING: FindingRecord = {
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded secret",
  file: "src/app.ts",
  start_line: 2,
  end_line: 2,
  rationale: "A live key is committed.",
  suggestion: "Move it to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
};

const sf = (path: string, finding_lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines });
const SMART: SmartDiffResponse = {
  groups: [
    { role: "core", files: [sf("src/app.ts", [2])] },
    { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
};

function setup(over: { smart?: SmartDiffResponse; reviewed?: boolean; findings?: FindingRecord[] } = {}) {
  const calls: string[] = [];
  const smart = over.smart ?? SMART;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      const body =
        key === "GET /pulls/p1/comments"
          ? []
          : key === "GET /pulls/p1/smart-diff"
            ? smart
            : key === "POST /findings/f1/accept"
              ? { finding: { ...FINDING, accepted_at: "2026-12-10T10:00:00Z" } }
              : { error: { message: "no route" } };
      const status = key in { "GET /pulls/p1/comments": 1, "GET /pulls/p1/smart-diff": 1, "POST /findings/f1/accept": 1 } ? 200 : 404;
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
        <DiffTab
          prId="p1"
          filesCount={FILES.length}
          files={FILES}
          canComment
          findings={over.findings ?? [FINDING]}
          reviewed={over.reviewed ?? true}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return calls;
}

describe("DiffTab", () => {
  it("Smart order: groups, counter, the finding card under its line, Accept, and the comments toggle", async () => {
    const calls = setup();
    const core = await screen.findByRole("button", { name: /Core/ });
    expect(core).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /Boilerplate/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByLabelText("1 file with findings")).toBeInTheDocument();
    expect(screen.queryByText("pnpm-lock.yaml")).not.toBeInTheDocument();

    // card right under line 2 ("second"), before line 3 ("third")
    const card = screen.getByText("Hardcoded secret");
    expect(screen.getByText("second").compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getByText("third")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("A live key is committed.")).toBeInTheDocument();
    expect(screen.getByText("Move it to an environment variable.")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Accept"));
    await waitFor(() => expect(calls).toContain("POST /findings/f1/accept"));

    fireEvent.click(screen.getByRole("button", { name: "Hide comments (1)" }));
    expect(screen.queryByText("Hardcoded secret")).not.toBeInTheDocument();
    expect(screen.getByTestId("file-finding-dot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show comments (1)" })).toBeInTheDocument();
  });

  it("Original order: the files as GitHub lists them, no group headers", async () => {
    setup();
    await screen.findByRole("button", { name: /Core/ });
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.queryByRole("button", { name: /Core/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    const lock = screen.getByText("pnpm-lock.yaml");
    expect(lock.compareDocumentPosition(screen.getByText("src/app.ts")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("before the first review: a note and no counter", async () => {
    setup({ reviewed: false, findings: [] });
    await screen.findByRole("button", { name: /Core/ });
    expect(screen.getByText(/Review not run yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/with findings/)).not.toBeInTheDocument();
  });

  it("falls back to the original order when smart-diff does not cover every file", async () => {
    setup({ smart: { ...SMART, groups: [SMART.groups[0]!] } });
    expect(await screen.findByText(/Smart order is unavailable/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Core/ })).not.toBeInTheDocument();
    expect(screen.getByText("pnpm-lock.yaml")).toBeInTheDocument();
    expect(screen.getByText("src/app.ts")).toBeInTheDocument();
  });
});
