/* OnboardingTourView — the page (AC-3, AC-5, AC-8, AC-11, AC-12, AC-18, AC-47, AC-48, AC-50, NFR-6): every row of the
   table "States", every notice action, the copy buttons, the contents and the address. Real hooks and QueryClient;
   only fetch, the clipboard, mermaid and the shell are stubbed. */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { OnboardingTourState } from "@devdigest/shared";
import onboardingTour from "../../../../../../../messages/en/onboardingTour.json";
import common from "../../../../../../../messages/en/common.json";
import { exampleTour, skeletonTour, tourState, translator } from "../../test-fixtures";
import { buildTourMarkdown } from "../../tour-markdown";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/repos/r1/onboarding-tour",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const repo = vi.hoisted(() => ({ notFound: false }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/payments-api", default_branch: "main" } }),
  useRepoNotFound: () => repo.notFound,
}));
vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: "dark", toggle: vi.fn(), set: vi.fn() }) }));
vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), parse: vi.fn(async () => true), render: vi.fn(async () => ({ svg: "<svg></svg>" })) },
}));

import { OnboardingTourView } from "./OnboardingTourView";

type Route = (init?: RequestInit) => unknown | Promise<unknown>;
const GET = "GET /repos/r1/onboarding-tour";
const POST = "POST /repos/r1/onboarding-tour";
const INDEX = "GET /repos/r1/index-state";

function stub(routes: Record<string, Route>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      const route = routes[key];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      const out = await route(init);
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

const indexState = (updatedAt = "t1") => ({ status: "full", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt });
const serverError = () => new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
const noTour = (over: Partial<OnboardingTourState> = {}) => tourState({ tour: null, last_generation: null, ...over });
/** A tour whose index covers everything, so that no coverage notice stands in the way. */
const full = (over: Partial<OnboardingTourState> = {}) => tourState({ tour: exampleTour({ files_indexed: 12450 }), ...over });

let qc: QueryClient;
function renderView() {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ onboardingTour, common }}>
        <OnboardingTourView repoId="r1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  repo.notFound = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const button = (name: string) => screen.getByRole("button", { name });

describe("the states (AC-3)", () => {
  it("loading: placeholders with a status region", () => {
    stub({ [GET]: () => new Promise(() => undefined), [INDEX]: () => indexState() });
    renderView();
    expect(screen.getByRole("status", { name: "Loading the onboarding tour" })).toBeInTheDocument();
  });

  it("the page failed to load: the title and Retry, which asks again", async () => {
    let answer: OnboardingTourState | Response = serverError();
    const calls = stub({ [GET]: () => answer, [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Couldn’t load the onboarding tour")).toBeInTheDocument();
    answer = full();
    fireEvent.click(button("Retry"));
    expect(await screen.findByRole("heading", { name: "Architecture overview" })).toBeInTheDocument();
    expect(calls.filter((c) => c === GET).length).toBeGreaterThanOrEqual(2);
  });

  it("cloned, no tour: the text and the button, which starts a generation and shows the running state", async () => {
    let current = noTour();
    const calls = stub({ [GET]: () => current, [POST]: () => ({ status: "generating" }), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Generate onboarding tour", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByText(/It takes 30–60 seconds and one model call\./)).toBeInTheDocument();
    current = noTour({ generating: true });
    fireEvent.click(button("Generate onboarding tour"));
    expect(await screen.findByText("Generating the onboarding tour…")).toBeInTheDocument();
    expect(calls).toContain(POST);
    expect(screen.getByText("This usually takes 30–60 seconds. You can leave this page.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate onboarding tour" })).toBeNull();
  });

  it("the first generation runs, seen from the start: no button", async () => {
    stub({ [GET]: () => noTour({ generating: true }), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Generating the onboarding tour…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Generate|Regenerate/ })).toBeNull();
  });

  it("the first generation broke (internal): the empty state with the notice above it", async () => {
    stub({
      [GET]: () => noTour({ last_failure: { reason: "internal", at: new Date().toISOString() } }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(await screen.findByText(/The last generation failed just now: DevDigest could not collect the facts\./)).toBeInTheDocument();
    expect(button("Generate onboarding tour")).toBeInTheDocument();
  });

  it("no clone, cloning: the text and no button", async () => {
    stub({ [GET]: () => noTour({ repo_state: "cloning" }), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("The repository is still being cloned")).toBeInTheDocument();
    expect(screen.getByText("The tour can be generated as soon as cloning finishes.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Clone|Generate/ })).toBeNull();
  });

  it("no clone, cloning failed: the text with the name and Clone again, which refreshes the repository", async () => {
    const calls = stub({
      [GET]: () => noTour({ repo_state: "clone_failed" }),
      "POST /repos/r1/refresh": () => ({}),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(await screen.findByText("Cloning failed")).toBeInTheDocument();
    expect(screen.getByText(/DevDigest has no local copy of acme\/payments-api\./)).toBeInTheDocument();
    fireEvent.click(button("Clone again"));
    await waitFor(() => expect(calls).toContain("POST /repos/r1/refresh"));
  });

  it("a generation runs, a tour exists: the tour stays and Regenerate reads Regenerating…, still focusable", async () => {
    stub({ [GET]: () => full({ generating: true }), [INDEX]: () => indexState() });
    renderView();
    const regenerate = await screen.findByRole("button", { name: "Regenerating…" });
    expect(regenerate).toHaveAttribute("aria-disabled", "true");
    expect(regenerate).not.toBeDisabled();
    expect(screen.getByRole("heading", { name: "Critical paths" })).toBeInTheDocument();
    regenerate.focus();
    fireEvent.click(regenerate);
    expect(regenerate).toHaveFocus();
  });

  it("no clone, a tour exists: the tour with a notice, and Regenerate cannot be pressed", async () => {
    const calls = stub({ [GET]: () => full({ repo_state: "clone_failed" }), [POST]: () => ({}), "POST /repos/r1/refresh": () => ({}), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Cloning failed")).toBeInTheDocument();
    const regenerate = button("Regenerate");
    expect(regenerate).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(regenerate);
    expect(calls).not.toContain(POST);
    fireEvent.click(button("Clone again"));
    await waitFor(() => expect(calls).toContain("POST /repos/r1/refresh"));
  });

  it("a repository that is cloning, with a tour: the notice has no button", async () => {
    stub({ [GET]: () => full({ repo_state: "cloning" }), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("The repository is still being cloned")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clone again" })).toBeNull();
  });

  it("an unknown repository: the product's No repo selected", () => {
    repo.notFound = true;
    stub({});
    renderView();
    expect(screen.getByText(common.repoNotFound.title)).toBeInTheDocument();
  });

  it("a failed poll keeps the tour; the error state only comes without data", async () => {
    let answer: OnboardingTourState | Response = full();
    stub({ [GET]: () => answer, [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByRole("heading", { name: "Critical paths" })).toBeInTheDocument();
    answer = serverError();
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["onboarding-tour", "r1"] });
    });
    expect(screen.getByRole("heading", { name: "Critical paths" })).toBeInTheDocument();
    expect(screen.queryByText("Couldn’t load the onboarding tour")).toBeNull();
  });
});

describe("the header (AC-47, AC-11)", () => {
  it("the title, the line about files, the usage line and the status regions", async () => {
    stub({ [GET]: () => tourState(), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByRole("heading", { level: 1, name: "Onboarding for payments-api" })).toBeInTheDocument();
    expect(screen.getByText(/Generated from index of 5,000 files · last refreshed/)).toBeInTheDocument();
    expect(screen.getByText("Last generation: 1 model call · 4,310 tokens · $0.0013")).toBeInTheDocument();
    expect(screen.getAllByRole("status").length).toBeGreaterThanOrEqual(3);
  });

  it("the usage line when no request was made", async () => {
    stub({
      [GET]: () => full({ tour: skeletonTour("no_key", { files_indexed: 12450 }), last_generation: { at: "2026-12-14T09:30:00.000Z", model_requests: 0, tokens_in: null, tokens_out: null, cost_usd: null } }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(await screen.findByText("Last generation: no model call")).toBeInTheDocument();
  });

  it("Regenerate starts a generation (AC-11)", async () => {
    const calls = stub({ [GET]: () => full(), [POST]: () => ({ status: "generating" }), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));
    await waitFor(() => expect(calls).toContain(POST));
    expect(await screen.findByRole("button", { name: "Regenerating…" })).toBeInTheDocument();
  });
});

describe("the notices and their actions (AC-5)", () => {
  it("no_key: the reason and a link to Settings", async () => {
    stub({ [GET]: () => full({ tour: skeletonTour("no_key", { files_indexed: 12450 }) }), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Facts only")).toBeInTheDocument();
    expect(screen.getByText(/There is no API key for the chosen model\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Settings" })).toHaveAttribute("href", "/settings/api-keys");
  });

  it("several notices at once, each with its text", async () => {
    stub({
      [GET]: () => tourState({ outdated: true, last_failure: { reason: "timeout", at: new Date().toISOString() }, tour: skeletonTour("timeout") }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(await screen.findByText(/The last regeneration failed just now/)).toBeInTheDocument();
    expect(screen.getByText(/The model did not answer in 90 seconds\.$/, { selector: "div" })).toBeInTheDocument();
    expect(screen.getByText("The code changed since this tour was generated. Regenerate to update it.")).toBeInTheDocument();
    expect(screen.getByText(/Based on 5,000 of 12,450 files\./)).toBeInTheDocument();
  });

  it("Resync index waits for the index state: no POST before it answers, and a press after it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const calls = stub({
      [GET]: () => full({ tour: skeletonTour("no_index", { files_indexed: 12450 }) }),
      [INDEX]: async () => {
        await gate;
        return indexState();
      },
      "POST /repos/r1/resync": () => ({ status: "ok" }),
    });
    renderView();
    const resync = await screen.findByRole("button", { name: "Resync index" });
    expect(resync).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(resync);
    expect(calls).not.toContain("POST /repos/r1/resync");
    release();
    await waitFor(() => expect(resync).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(resync);
    await waitFor(() => expect(calls).toContain("POST /repos/r1/resync"));
    expect(await screen.findByRole("button", { name: "Resyncing…" })).toHaveAttribute("aria-disabled", "true");
  });

  it("a resync that writes a new index row ends with The index is updated", async () => {
    let updated = "t1";
    stub({
      [GET]: () => full({ tour: skeletonTour("no_index", { files_indexed: 12450 }) }),
      [INDEX]: () => indexState(updated),
      "POST /repos/r1/resync": () => {
        updated = "t2";
        return { status: "ok" };
      },
    });
    renderView();
    const resync = await screen.findByRole("button", { name: "Resync index" });
    await waitFor(() => expect(resync).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(resync);
    expect(await screen.findByText("The index is updated. Regenerate the tour.", {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Resync index" })).toBeInTheDocument();
  });

  it("a resync that writes nothing for 120 seconds says it takes longer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stub({
      [GET]: () => full({ tour: skeletonTour("no_index", { files_indexed: 12450 }) }),
      [INDEX]: () => indexState("same"),
      "POST /repos/r1/resync": () => ({ status: "ok" }),
    });
    renderView();
    const resync = await screen.findByRole("button", { name: "Resync index" });
    await waitFor(() => expect(resync).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(resync);
    await act(() => vi.advanceTimersByTimeAsync(120_500));
    expect(await screen.findByText("The resync is taking longer than expected. Try again in a moment.")).toBeInTheDocument();
  });
});

describe("copy (AC-48, AC-50)", () => {
  it("Copy as Markdown puts the document of the tour on the clipboard and says so for 4 seconds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const state = full();
    stub({ [GET]: () => state, [INDEX]: () => indexState() });
    renderView();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(await screen.findByRole("button", { name: "Copy as Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(buildTourMarkdown({ state, repoFullName: "acme/payments-api" }, translator())));
    expect(await screen.findByText("Markdown copied.")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(screen.queryByText("Markdown copied.")).toBeNull();
  });

  it("Share link copies the address without the part after #", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    window.history.replaceState(null, "", "/repos/r1/onboarding-tour#first-tasks");
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Share link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0]?.[0]).toMatch(/\/repos\/r1\/onboarding-tour$/);
    expect(await screen.findByText("Link copied. It opens only on this computer.")).toBeInTheDocument();
  });

  it("a clipboard that refuses: Could not copy. beside the pressed button, no success text", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Copy as Markdown" }));
    expect(await screen.findByText("Could not copy.")).toBeInTheDocument();
    expect(screen.queryByText("Markdown copied.")).toBeNull();
    fireEvent.click(button("Share link"));
    await waitFor(() => expect(screen.getAllByText("Could not copy.")).toHaveLength(2));
    expect(screen.queryByText(/Link copied/)).toBeNull();
  });

  it("Copy as Markdown also works while a generation runs (EC-25)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    stub({ [GET]: () => full({ generating: true }), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Copy as Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
  });
});

describe("the contents and the address (AC-8)", () => {
  it("a press opens a closed card, marks it as current and writes the address", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    const header = await screen.findByRole("button", { name: "First tasks" });
    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    const nav = screen.getByRole("navigation", { name: "ON THIS PAGE" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Architecture overview",
      "Critical paths",
      "How to run locally",
      "Guided reading path",
      "First tasks",
    ]);
    expect(within(nav).getByRole("link", { name: "Architecture overview" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(within(nav).getByRole("link", { name: "First tasks" }));
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(window.location.hash).toBe("#first-tasks");
    expect(scroll).toHaveBeenCalled();
    expect(within(nav).getByRole("link", { name: "First tasks" })).toHaveAttribute("aria-current", "true");
    expect(within(nav).getByRole("link", { name: "Architecture overview" })).not.toHaveAttribute("aria-current");
  });

  it("an address with #first-tasks opens at that card", async () => {
    const scroll = vi.fn(function (this: Element) {
      scrolled.push(this.id);
    });
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, "", "/repos/r1/onboarding-tour#first-tasks");
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    await screen.findByRole("heading", { name: "First tasks" });
    await waitFor(() => expect(scrolled).toEqual(["first-tasks"]));
    expect(button("First tasks")).toHaveAttribute("aria-expanded", "true");
  });

  it("works where scrollIntoView and IntersectionObserver do not exist", async () => {
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    const nav = await screen.findByRole("navigation", { name: "ON THIS PAGE" });
    expect(() => fireEvent.click(within(nav).getByRole("link", { name: "Critical paths" }))).not.toThrow();
  });
});

describe("the result arrives without a reload (AC-12, AC-18)", () => {
  it("a first generation that ends while the page is open: the tour appears within 5 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current: OnboardingTourState = noTour({ generating: true });
    stub({ [GET]: () => current, [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Generating the onboarding tour…")).toBeInTheDocument();
    current = full();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByRole("heading", { name: "Critical paths" })).toBeInTheDocument();
    expect(screen.queryByText("Generating the onboarding tour…")).toBeNull();
  });

  it("a regeneration that fails while the earlier tour is on the screen: the notice appears within 5 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current: OnboardingTourState = full({ generating: true });
    stub({ [GET]: () => current, [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByRole("button", { name: "Regenerating…" })).toBeInTheDocument();
    current = full({ last_failure: { reason: "timeout", at: new Date().toISOString() } });
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByText(/The last regeneration failed just now/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeInTheDocument();
  });

  it("Clone again: the page shows cloning, then the empty state within the poll after cloning ends", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let current: OnboardingTourState = noTour({ repo_state: "clone_failed" });
    stub({
      [GET]: () => current,
      "POST /repos/r1/refresh": () => {
        current = noTour({ repo_state: "cloning" });
        return {};
      },
      [INDEX]: () => indexState(),
    });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Clone again" }));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByText("The repository is still being cloned")).toBeInTheDocument();
    current = noTour();
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(await screen.findByRole("button", { name: "Generate onboarding tour" })).toBeInTheDocument();
  });
});

describe("the notices, all rows, in the order of section 3 (AC-5)", () => {
  it("clone, failure, skeleton, outdated and coverage stand in this order between the header and the cards", async () => {
    stub({
      [GET]: () =>
        tourState({
          repo_state: "clone_failed",
          outdated: true,
          last_failure: { reason: "model_error", at: new Date().toISOString() },
          tour: skeletonTour("no_index"),
        }),
      [INDEX]: () => indexState(),
    });
    renderView();
    const order = [
      await screen.findByRole("heading", { level: 1 }),
      screen.getByText("Cloning failed"),
      screen.getByText(/The last regeneration failed just now: The model request failed\. You see the previous tour\./),
      screen.getByText("Facts only"),
      screen.getByText("The code changed since this tour was generated. Regenerate to update it."),
      screen.getByText(/Based on 5,000 of 12,450 files\./),
      screen.getByRole("heading", { name: "Architecture overview" }),
    ];
    expect(order[0]!.compareDocumentPosition(order[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1]!.compareDocumentPosition(order[2]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[2]!.compareDocumentPosition(order[3]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[3]!.compareDocumentPosition(order[4]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[4]!.compareDocumentPosition(order[5]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[5]!.compareDocumentPosition(order[6]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resync index" })).toBeInTheDocument();
  });

  it("the file-name basis, with its language, and the line about the files of the tree", async () => {
    stub({
      [GET]: () => tourState({ tour: exampleTour({ basis: "file_names", main_language: "Go", files_indexed: 12450, tree_files: 321 }) }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(
      await screen.findByText("The import graph is not available for Go. Critical paths and the reading path follow file names, not imports."),
    ).toBeInTheDocument();
    expect(screen.getByText(/^Generated from 321 files · last refreshed/)).toBeInTheDocument();
    expect(screen.queryByText(/Based on/)).toBeNull();
  });

  it("an internal failure of a regeneration keeps the tour and says so (EC-14)", async () => {
    stub({
      [GET]: () => full({ last_failure: { reason: "internal", at: new Date().toISOString() } }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(
      await screen.findByText("The last regeneration failed just now: DevDigest could not collect the facts. You see the previous tour."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "First tasks" })).toBeInTheDocument();
  });
});

describe("the usage line, the other rows on the page (AC-47, EC-22, EC-23)", () => {
  it("price unknown, no usage reported, a free model: each text, from last_generation", async () => {
    let current = full({ last_generation: { at: "2026-12-14T09:30:00.000Z", model_requests: 1, tokens_in: 4000, tokens_out: 310, cost_usd: null } });
    stub({ [GET]: () => current, [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Last generation: 1 model call · 4,310 tokens · cost unknown")).toBeInTheDocument();
    current = full({ last_generation: { at: "2026-12-14T09:30:00.000Z", model_requests: 1, tokens_in: null, tokens_out: null, cost_usd: null } });
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["onboarding-tour", "r1"] });
    });
    expect(await screen.findByText("Last generation: 1 model call · tokens unknown · cost unknown")).toBeInTheDocument();
    current = full({ last_generation: { at: "2026-12-14T09:30:00.000Z", model_requests: 1, tokens_in: 4000, tokens_out: 310, cost_usd: 0 } });
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["onboarding-tour", "r1"] });
    });
    expect(await screen.findByText("Last generation: 1 model call · 4,310 tokens · $0.0000")).toBeInTheDocument();
  });

  it("a failed regeneration with the earlier tour: the usage line is about the failed one, the notice explains", async () => {
    stub({
      [GET]: () =>
        full({
          last_failure: { reason: "timeout", at: new Date().toISOString() },
          last_generation: { at: new Date().toISOString(), model_requests: 1, tokens_in: null, tokens_out: null, cost_usd: null },
        }),
      [INDEX]: () => indexState(),
    });
    renderView();
    expect(await screen.findByText("Last generation: 1 model call · tokens unknown · cost unknown")).toBeInTheDocument();
    expect(screen.getByText(/The last regeneration failed just now: The model did not answer in 90 seconds\./)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Critical paths" })).toBeInTheDocument();
  });
});

describe("the buttons of the header, in detail (AC-8, AC-48, AC-50, NFR-6)", () => {
  it("Share link copies the address of the page, whole", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    window.history.replaceState(null, "", "/repos/r1/onboarding-tour");
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Share link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/repos/r1/onboarding-tour`));
  });

  it("the note of Share link stands 4 seconds beside its button", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    const share = await screen.findByRole("button", { name: "Share link" });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(share);
    expect(await within(share.parentElement!).findByText("Link copied. It opens only on this computer.")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(3500));
    expect(screen.getByText("Link copied. It opens only on this computer.")).toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(700));
    expect(screen.queryByText("Link copied. It opens only on this computer.")).toBeNull();
  });

  it("Could not copy. stands beside the pressed button only, for 4 seconds", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    const share = await screen.findByRole("button", { name: "Share link" });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(share);
    expect(await within(share.parentElement!).findByText("Could not copy.")).toBeInTheDocument();
    expect(within(button("Copy as Markdown").parentElement!).queryByText("Could not copy.")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(4100));
    expect(screen.queryByText("Could not copy.")).toBeNull();
  });

  it("Copy as Markdown without a clone copies the tour on the screen, with the notices that apply (EC-25)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    stub({ [GET]: () => full({ repo_state: "clone_failed", outdated: true }), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Copy as Markdown" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const doc = writeText.mock.calls[0]?.[0] as string;
    expect(
      doc.startsWith(
        "# Onboarding for `acme/payments-api`\n\nGenerated by DevDigest from commit 807353b on 2026-12-14.\n\n> The code changed since this tour was generated. Regenerate to update it.\n\n## Architecture overview\n",
      ),
    ).toBe(true);
    expect(doc).not.toContain("Cloning failed");
  });

  it("Regenerate that cannot be pressed because there is no clone keeps the focus", async () => {
    const calls = stub({ [GET]: () => full({ repo_state: "clone_failed" }), [POST]: () => ({}), [INDEX]: () => indexState() });
    renderView();
    const regenerate = await screen.findByRole("button", { name: "Regenerate" });
    regenerate.focus();
    fireEvent.click(regenerate);
    expect(regenerate).toHaveFocus();
    expect(regenerate).not.toBeDisabled();
    expect(calls).not.toContain(POST);
  });
});

describe("the part that is being read (section 1, contents)", () => {
  it("follows the card that the browser reports as visible, bold and current for a screen reader", async () => {
    const seen: { cb: (entries: unknown[]) => void }[] = [];
    class FakeObserver {
      constructor(cb: (entries: unknown[]) => void) {
        seen.push({ cb });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    const nav = await screen.findByRole("navigation", { name: "ON THIS PAGE" });
    await waitFor(() => expect(seen.length).toBeGreaterThan(0));
    const target = screen.getByRole("region", { name: "How to run locally" });
    act(() => {
      for (const o of seen) o.cb([{ target, isIntersecting: true }]);
    });
    const current = within(nav).getByRole("link", { name: "How to run locally" });
    expect(current).toHaveAttribute("aria-current", "true");
    expect(current.style.fontWeight).toBe("700");
    expect(within(nav).getByRole("link", { name: "Architecture overview" })).not.toHaveAttribute("aria-current");
  });
});

describe("announcements without moving the focus (NFR-7)", () => {
  const inStatus = (text: string) => expect(screen.getByText(text).closest("[role='status']")).not.toBeNull();

  it("the first generation runs: the text stands in a status region", async () => {
    stub({ [GET]: () => noTour({ generating: true }), [INDEX]: () => indexState() });
    renderView();
    await screen.findByText("Generating the onboarding tour…");
    inStatus("Generating the onboarding tour…");
  });

  it("a regeneration runs: Regenerating… stands in a status region", async () => {
    stub({ [GET]: () => full({ generating: true }), [INDEX]: () => indexState() });
    renderView();
    await screen.findByRole("button", { name: "Regenerating…" });
    inStatus("Regenerating…");
  });

  it("a resync starts and ends: Resyncing… and the end text stand in a status region", async () => {
    let updated = "t1";
    // The answer waits until "Resyncing…" was looked at: a fast answer would end the state too early.
    let finishPost: () => void = () => undefined;
    const posted = new Promise<void>((resolve) => (finishPost = resolve));
    stub({
      [GET]: () => full({ tour: skeletonTour("no_index", { files_indexed: 12450 }) }),
      [INDEX]: () => indexState(updated),
      "POST /repos/r1/resync": async () => {
        await posted;
        updated = "t2";
        return { status: "ok" };
      },
    });
    renderView();
    const resync = await screen.findByRole("button", { name: "Resync index" });
    await waitFor(() => expect(resync).not.toHaveAttribute("aria-disabled"));
    fireEvent.click(resync);
    await screen.findByRole("button", { name: "Resyncing…" });
    inStatus("Resyncing…");
    finishPost();
    await screen.findByText("The index is updated. Regenerate the tour.", {}, { timeout: 5000 });
    inStatus("The index is updated. Regenerate the tour.");
  });

  it("Markdown copied. and Link copied. stand in a status region", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    stub({ [GET]: () => full(), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Copy as Markdown" }));
    await screen.findByText("Markdown copied.");
    inStatus("Markdown copied.");
    fireEvent.click(button("Share link"));
    await screen.findByText("Link copied. It opens only on this computer.");
    inStatus("Link copied. It opens only on this computer.");
  });
});
