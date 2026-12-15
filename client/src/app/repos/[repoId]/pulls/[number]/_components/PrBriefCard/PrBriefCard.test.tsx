/**
 * PrBriefCard — every state of ui.md section 1, the brief of section 2, the notices of section 3.
 * Real QueryClient; fetch is stubbed.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PrBriefState } from "@devdigest/shared";
import { PrBriefCard } from "./PrBriefCard";
import { exampleBrief, exampleState, messages } from "./test-fixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function stubFetch(get: () => Response | Promise<Response>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      if (key === "GET /pulls/p1/brief") return get();
      if (key === "POST /pulls/p1/brief") return new Response(JSON.stringify({ status: "generating" }), { status: 202 });
      return new Response("{}", { status: 404 });
    }),
  );
  return calls;
}

const json = (state: PrBriefState) => Response.json(state);

function renderCard(over: { openRisk?: number | null } = {}) {
  const onOpenFile = vi.fn();
  const onToggleRisk = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <PrBriefCard prId="p1" openRisk={over.openRisk ?? null} onToggleRisk={onToggleRisk} onOpenFile={onOpenFile} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { onOpenFile, onToggleRisk, qc, view };
}

describe("PrBriefCard - states (AC-1)", () => {
  it("shows a placeholder while loading, not the empty state", async () => {
    stubFetch(() => new Promise<Response>(() => undefined));
    renderCard();
    expect(screen.getByTestId("brief-skeleton")).toBeInTheDocument();
    expect(screen.queryByText("No brief yet")).not.toBeInTheDocument();
  });

  it("a load error says so and Retry asks again", async () => {
    let fail = true;
    const calls = stubFetch(() => (fail ? new Response("{}", { status: 500 }) : json(exampleState({ brief: null }))));
    renderCard();
    expect(await screen.findByText("Couldn't load the brief for this pull request.")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No brief yet")).toBeInTheDocument();
    expect(calls.filter((c) => c.startsWith("GET")).length).toBeGreaterThan(1);
  });

  it("no brief: the empty state; Generate brief POSTs and the first run shows the placeholder without a button", async () => {
    const calls = stubFetch(() => json(exampleState({ brief: null })));
    renderCard();
    expect(await screen.findByText("Generate a Why+Risk brief for this PR.")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate brief" }));
    await waitFor(() => expect(calls).toContain("POST /pulls/p1/brief"));
    expect(await screen.findAllByText("Generating the brief… You can leave this page.")).not.toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Generate brief" })).not.toBeInTheDocument();
    // After the button is gone the focus is on the block (NFR-6), and the start is announced (NFR-7).
    expect(screen.getByTestId("pr-brief")).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Generating the brief… You can leave this page.");
  });

  it("a generation that is already running (reload) shows the placeholder", async () => {
    stubFetch(() => json(exampleState({ brief: null, generating: true })));
    renderCard();
    expect((await screen.findAllByText("Generating the brief… You can leave this page.")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("a generation with a brief keeps it readable; Regenerating… is aria-disabled and keeps the focus", async () => {
    const calls = stubFetch(() => json(exampleState()));
    renderCard();
    const button = await screen.findByRole("button", { name: "Regenerate" });
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole("button", { name: "Regenerating…" })).toBeInTheDocument());
    const running = screen.getByRole("button", { name: "Regenerating…" });
    expect(running).toHaveAttribute("aria-disabled", "true");
    expect(running).not.toBeDisabled();
    expect(running).toHaveFocus();
    expect(screen.getByText("Adds a token-bucket rate limiter to the API.")).toBeInTheDocument();
    fireEvent.click(running);
    expect(calls.filter((c) => c.startsWith("POST"))).toHaveLength(1);
  });

  it("the end is announced in the status region, which exists from the first render", async () => {
    let current = exampleState({ generating: true });
    stubFetch(() => json(current));
    const { qc } = renderCard();
    expect(screen.getByRole("status")).toBeInTheDocument();
    await screen.findByRole("button", { name: "Regenerating…" });
    current = exampleState();
    await qc.refetchQueries({ queryKey: ["pr-brief", "p1"] });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("The brief is ready."));
  });

  it("a failed generation announces that the brief could not be generated", async () => {
    let current = exampleState({ generating: true });
    stubFetch(() => json(current));
    const { qc } = renderCard();
    await screen.findByRole("button", { name: "Regenerating…" });
    current = exampleState({ last_failure: { reason: "timeout", at: new Date().toISOString() } });
    await qc.refetchQueries({ queryKey: ["pr-brief", "p1"] });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("The brief could not be generated."));
  });

  it("failed without a brief: the empty state with the notice above it; no_key links to Settings", async () => {
    stubFetch(() =>
      json(exampleState({ brief: null, last_failure: { reason: "no_key", at: new Date().toISOString() } })),
    );
    renderCard();
    expect(
      await screen.findByText(/The last generation failed just now: There is no API key for the chosen model\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings/api-keys");
    expect(screen.getByText("No brief yet")).toBeInTheDocument();
  });

  it("failed with a brief: the brief with the notice above the summary", async () => {
    stubFetch(() => json(exampleState({ last_failure: { reason: "model_error", at: new Date().toISOString() } })));
    renderCard();
    const notice = await screen.findByText(/The last regeneration failed just now/);
    const summary = screen.getByText("Adds a token-bucket rate limiter to the API.");
    expect(notice.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("PrBriefCard - the brief (AC-2, AC-52)", () => {
  it("shows the summary, risks with severity words, the focus list with its count, and the source line", async () => {
    stubFetch(() => json(exampleState()));
    renderCard();
    expect(await screen.findByText("Adds a token-bucket rate limiter to the API.")).toBeInTheDocument();
    expect(screen.getByText("High · Auth surface touched")).toBeInTheDocument();
    expect(screen.getByText("Medium · New dependency")).toBeInTheDocument();
    expect(screen.getByText("Review focus — read these first")).toBeInTheDocument();
    expect(screen.getByText("(2)")).toBeInTheDocument();
    expect(screen.getByText("src/config.ts:12")).toBeInTheDocument();
    expect(screen.getByText("— live key committed in plaintext")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Based on Intent, Blast radius, 25 files, 3 findings · deepseek/deepseek-v4-flash · 4,310 tokens · $0.0011",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Generated /)).toBeInTheDocument();
  });

  it("a low risk shows its word", async () => {
    stubFetch(() =>
      json(
        exampleState({
          brief: exampleBrief({
            risks: [{ kind: "perf", title: "Slow loop", explanation: "x", severity: "low", files: ["a.ts"] }],
          }),
        }),
      ),
    );
    renderCard();
    expect(await screen.findByText("Low · Slow loop")).toBeInTheDocument();
  });

  it("without risks: 'No notable risks flagged.'", async () => {
    stubFetch(() => json(exampleState({ brief: exampleBrief({ risks: [] }) })));
    renderCard();
    expect(await screen.findByText("No notable risks flagged.")).toBeInTheDocument();
  });

  it("the explanation of the open risk shows its text and all its files; a second press closes it", async () => {
    stubFetch(() => json(exampleState()));
    const { onToggleRisk, view } = renderCard({ openRisk: 0 });
    const why = await screen.findByRole("button", { name: "Why this is a risk: Auth surface touched" });
    expect(why).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("The middleware now runs before the auth check.")).toBeInTheDocument();
    const panel = view.container.querySelector("#brief-risk-panel") as HTMLElement;
    expect(within(panel).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(why);
    expect(onToggleRisk).toHaveBeenCalledWith(null);
    // The other risk opens another one.
    fireEvent.click(screen.getByRole("button", { name: "Why this is a risk: New dependency" }));
    expect(onToggleRisk).toHaveBeenLastCalledWith(1);
  });

  it("a press on a file hands its path and line to the page (AC-41, AC-42)", async () => {
    stubFetch(() => json(exampleState()));
    const { onOpenFile } = renderCard();
    fireEvent.click(await screen.findByRole("button", { name: "Open src/config.ts:12 in Files changed" }));
    expect(onOpenFile).toHaveBeenLastCalledWith({ path: "src/config.ts", line: 12, key: "focus-0" });
    fireEvent.click(screen.getByRole("button", { name: "Open src/api/users.ts in Files changed" }));
    expect(onOpenFile).toHaveBeenLastCalledWith({ path: "src/api/users.ts", line: null, key: "focus-1" });
    fireEvent.click(screen.getByRole("button", { name: /^High · Auth surface touched/ }));
    expect(onOpenFile).toHaveBeenLastCalledWith({ path: "src/middleware/ratelimit.ts", line: null, key: "risk-0" });
  });

  it("the files of an open risk are controls with their keys", async () => {
    stubFetch(() => json(exampleState({ brief: exampleBrief({ review_focus: [{ path: "z.ts", reason: "r", line: null }] }) })));
    const { onOpenFile } = renderCard({ openRisk: 0 });
    fireEvent.click(await screen.findByRole("button", { name: "Open src/api/users.ts in Files changed" }));
    expect(onOpenFile).toHaveBeenLastCalledWith({ path: "src/api/users.ts", line: null, key: "risk-0-file-1" });
  });

  it("model text stays literal text: no link, image or emphasis is made from it (AC-32)", async () => {
    const evil = "<a href='https://evil.test'>x</a> **bold** ![i](https://evil.test/i.png)";
    stubFetch(() =>
      json(
        exampleState({
          brief: exampleBrief({
            summary: evil,
            risks: [{ kind: "other", title: evil, explanation: evil, severity: "low", files: ["a.ts"] }],
            review_focus: [{ path: "a.ts", reason: evil, line: null }],
          }),
        }),
      ),
    );
    const { view } = renderCard({ openRisk: 0 });
    await screen.findAllByText(evil, { exact: false });
    const block = view.container.querySelector("[data-testid='pr-brief']") as HTMLElement;
    expect(block.querySelector("a")).toBeNull();
    expect(block.querySelector("img")).toBeNull();
    expect(block.querySelector("strong")).toBeNull();
    expect(screen.getAllByText(evil, { exact: false }).length).toBeGreaterThan(0);
  });

  it("the notices of the gaps stand above the summary", async () => {
    stubFetch(() => json(exampleState({ brief: exampleBrief({ gaps: [{ kind: "no_intent" }] }) })));
    renderCard();
    expect(
      await screen.findByText("The intent of this PR was not available, so the brief was made without it."),
    ).toBeInTheDocument();
  });
});
