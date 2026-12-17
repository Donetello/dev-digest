/**
 * DiffTab — Smart order by default (groups, counters, finding cards under the line, Accept), Original order,
 * and the fallbacks (review not run yet, smart-diff does not cover pr.files). Real QueryClient; fetch is stubbed.
 */
import * as React from "react";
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

describe("DiffTab - arriving from the PR brief (AC-43, AC-56, EC-10)", () => {
  const toasts = vi.hoisted(() => ({ warning: vi.fn() }));
  vi.mock("@/lib/toast", () => ({ notify: { error: vi.fn(), warning: toasts.warning, success: vi.fn(), info: vi.fn() } }));

  const BIG_FILE: PrFile = {
    path: "src/big.ts",
    additions: 300,
    deletions: 0,
    patch: "@@ -0,0 +1,2 @@\n+const huge = 1;\n+export default huge;",
  };
  const DOC: PrFile = { path: "docs/guide.md", additions: 1, deletions: 0, patch: "@@ -0,0 +1,1 @@\n+# Guide text" };
  const ALL = [...FILES, BIG_FILE, DOC];
  const SMART_ALL: SmartDiffResponse = {
    groups: [
      { role: "core", files: [sf("src/app.ts"), sf("src/big.ts")] },
      { role: "docs", files: [sf("docs/guide.md")] },
      { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
    ],
    split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
  };

  function renderTarget(
    target: { path: string; line: number | null } | null,
    smart: () => Promise<Response> | Response,
    strict = false,
  ) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = new URL(url).pathname;
        if (path === "/pulls/p1/smart-diff") return smart();
        if (path === "/pulls/p1/comments") return Response.json([]);
        return new Response("{}", { status: 404 });
      }),
    );
    Element.prototype.scrollIntoView = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tree = (
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
          <DiffTab prId="p1" filesCount={ALL.length} files={ALL} findings={[]} reviewed target={target} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
    return render(strict ? <React.StrictMode>{tree}</React.StrictMode> : tree);
  }

  it("opens the collapsed Docs group and a large file, and marks the target (AC-43)", async () => {
    const view = renderTarget({ path: "docs/guide.md", line: 1 }, () => Response.json(SMART_ALL));
    expect(await screen.findByText("# Guide text")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Docs/ })).toHaveAttribute("aria-expanded", "true");
    expect(view.container.querySelectorAll("[data-brief-target-line]")).toHaveLength(1);
    cleanup();
    renderTarget({ path: "src/big.ts", line: null }, () => Response.json(SMART_ALL));
    expect(await screen.findByText("const huge = 1;")).toBeInTheDocument();
  });

  it("a target that is not in the files: a warning toast, nothing marked (AC-56)", async () => {
    toasts.warning.mockClear();
    const view = renderTarget({ path: "src/gone.ts", line: 3 }, () => Response.json(SMART_ALL));
    await screen.findByRole("button", { name: /Core/ });
    expect(toasts.warning).toHaveBeenCalledWith("File not in this PR's diff");
    expect(view.container.querySelector("[data-target-file]")).toBeNull();
    expect(view.container.querySelector("[data-brief-target-line]")).toBeNull();
  });

  it("the not-in-diff warning is raised once even under StrictMode (AC-56)", async () => {
    toasts.warning.mockClear();
    renderTarget({ path: "nope/missing2.ts", line: null }, () => Response.json(SMART_ALL), true);
    await screen.findByRole("button", { name: /Core/ });
    expect(toasts.warning).toHaveBeenCalledTimes(1);
  });

  it("while the Smart order loads, the jump happens once the list is there (EC-10)", async () => {
    let release!: (r: Response) => void;
    const gate = new Promise<Response>((r) => (release = r));
    const view = renderTarget({ path: "src/big.ts", line: 2 }, () => gate);
    expect(view.container.querySelector("[data-target-file]")).toBeNull();
    release(Response.json(SMART_ALL));
    await waitFor(() => expect(view.container.querySelector("[data-target-file]")).not.toBeNull());
    expect(view.container.querySelector("[data-brief-target-line]")).toHaveTextContent("export default huge;");
  });
});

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
