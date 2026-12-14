/* OnboardingTourView, repairs: the end of a generation is announced, the old resync text goes when a generation
   starts, and the page shows an error (or the tour) when the list of repositories cannot be loaded. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import onboardingTour from "../../../../../../../messages/en/onboardingTour.json";
import common from "../../../../../../../messages/en/common.json";
import { exampleTour, skeletonTour, tourState } from "../../test-fixtures";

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
const repo = vi.hoisted(() => ({ active: true }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({
    activeRepo: repo.active ? { id: "r1", full_name: "acme/payments-api", default_branch: "main" } : null,
  }),
  useRepoNotFound: () => false,
}));
vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: "dark", toggle: vi.fn(), set: vi.fn() }) }));
vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), parse: vi.fn(async () => true), render: vi.fn(async () => ({ svg: "<svg></svg>" })) },
}));

import { OnboardingTourView } from "./OnboardingTourView";

const GET = "GET /repos/r1/onboarding-tour";
const POST = "POST /repos/r1/onboarding-tour";
const INDEX = "GET /repos/r1/index-state";
const REPOS = "GET /repos";
const indexState = (updatedAt = "t1") => ({ status: "full", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt });
const serverError = () => new Response(JSON.stringify({ error: { message: "boom" } }), { status: 500 });
const full = (over = {}) => tourState({ tour: exampleTour({ files_indexed: 12450 }), ...over });

function stub(routes: Record<string, (init?: RequestInit) => unknown>) {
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

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ onboardingTour, common }}>
        <OnboardingTourView repoId="r1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  repo.active = true;
});

describe("C1: the end of a generation is announced in a region that was there before", () => {
  it("the region exists in the first render, empty", () => {
    stub({ [GET]: () => new Promise(() => undefined), [INDEX]: () => indexState() });
    renderView();
    const region = screen.getByTestId("tour-announcer");
    expect(region).toHaveAttribute("role", "status");
    expect(region).toHaveTextContent("");
  });

  it("the first generation starts and ends with a tour: the same region says so", async () => {
    let current = full({ tour: null, last_generation: null });
    stub({ [GET]: () => current, [POST]: () => ({ status: "generating" }), [INDEX]: () => indexState() });
    renderView();
    const region = screen.getByTestId("tour-announcer");
    fireEvent.click(await screen.findByRole("button", { name: "Generate onboarding tour" }));
    await waitFor(() => expect(region).toHaveTextContent("Generation started."));
    expect(screen.getByTestId("tour-announcer")).toBe(region);
    current = full({ generating: false });
    // The poll sees the end of the generation.
    await waitFor(() => expect(region).toHaveTextContent("The tour is ready."), { timeout: 8000 });
  }, 12000);

  it("a regeneration is announced once: by the label in its own region, not by the hidden one too", async () => {
    stub({ [GET]: () => full(), [POST]: () => ({ status: "generating" }), [INDEX]: () => indexState() });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Regenerate" }));
    const label = await screen.findByText("Regenerating…");
    expect(label.closest("[role='status']")).not.toBeNull();
    expect(screen.getByTestId("tour-announcer")).toHaveTextContent("");
  });

  it("a generation ends with a failure: the region says it failed", async () => {
    let current = full({ generating: true });
    stub({ [GET]: () => current, [INDEX]: () => indexState() });
    renderView();
    const region = screen.getByTestId("tour-announcer");
    await screen.findByRole("button", { name: "Regenerating…" });
    current = full({ generating: false, last_failure: { reason: "timeout", at: new Date().toISOString() } });
    await waitFor(() => expect(region).toHaveTextContent("The tour could not be generated."), { timeout: 8000 });
  }, 12000);
});

describe("C2: the resync texts go when a generation starts", () => {
  it("The index is updated. Regenerate the tour. is gone after Regenerate", async () => {
    let updated = "t1";
    stub({
      [GET]: () => full({ tour: skeletonTour("no_index", { files_indexed: 12450 }) }),
      [POST]: () => ({ status: "generating" }),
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
    await screen.findByText("The index is updated. Regenerate the tour.", {}, { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    await waitFor(() => expect(screen.queryByText("The index is updated. Regenerate the tour.")).toBeNull());
  }, 12000);
});

describe("C3: the list of repositories cannot be loaded", () => {
  it("the tour query fails without an active repository: the error and Retry, which recovers", async () => {
    repo.active = false;
    let tour: unknown = serverError();
    const calls = stub({ [GET]: () => tour, [REPOS]: () => serverError(), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Couldn’t load the onboarding tour")).toBeInTheDocument();
    tour = full();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(calls.filter((c) => c === REPOS).length).toBeGreaterThanOrEqual(2));
    expect(calls.filter((c) => c === GET).length).toBeGreaterThanOrEqual(2);
  });

  it("the tour came but the repositories failed: the error with Retry, no placeholders and no link from the id", async () => {
    repo.active = false;
    stub({ [GET]: () => full(), [REPOS]: () => serverError(), [INDEX]: () => indexState() });
    renderView();
    expect(await screen.findByText("Couldn’t load the onboarding tour")).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: "Loading the onboarding tour" })).toBeNull();
    expect(document.querySelector('a[href*="github.com/r1"]')).toBeNull();
  });
});
