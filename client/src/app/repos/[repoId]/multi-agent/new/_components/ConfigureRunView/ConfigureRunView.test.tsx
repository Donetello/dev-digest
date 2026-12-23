/**
 * Configure run against a stubbed fetch, with the real `Providers`, so "no toast" means no toast.
 * The shell is replaced: it is not part of this screen.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import common from "../../../../../../../../messages/en/common.json";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import { Providers } from "@/lib/providers";

const m = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), error: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: m.replace }),
  useSearchParams: () => new URLSearchParams(m.query),
  usePathname: () => "/repos/r1/multi-agent/new",
}));
vi.mock("@/lib/toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/toast")>();
  return { ...actual, notify: { ...actual.notify, error: m.error } };
});
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

import { ConfigureRunView } from "./ConfigureRunView";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const agent = (id: string, name: string, enabled = true, description = "") => ({ id, name, enabled, description });
const AGENTS = [agent("a1", "Security", true, "Flags secrets"), agent("a2", "Performance"), agent("a3", "Tests", false)];
const ESTIMATES = [
  { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06, runs_used: 3 },
  { agent_id: "a2", duration_ms: 7400, cost_usd: 0.05, runs_used: 3 },
];
const PULLS = [{ id: "p1", number: 482, title: "Add rate limiting", status: "needs_review" }];
const run = () => screen.getByRole("button", { name: /^Run multi-agent review/ });

let detail: () => Promise<Response>;
let start: () => Response;
let starts: unknown[] = [];
let requested: string[] = [];

beforeEach(() => {
  m.query = "";
  starts = [];
  requested = [];
  detail = async () => json({ id: "p1", number: 482, files: [{ path: "a.ts", patch: "@@ -1 +1 @@" }] });
  start = () => json({ id: "m1", pr_id: "p1", runs: [] }, 202);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      requested.push(new URL(url).pathname);
      if (url.endsWith("/repos")) return json([{ id: "r1", full_name: "acme/api" }]);
      if (url.endsWith("/repos/r1/pulls")) return json(PULLS);
      if (url.endsWith("/pulls/p1")) return detail();
      if (url.endsWith("/agents")) return json(AGENTS);
      if (url.endsWith("/agents/run-estimates")) return json(ESTIMATES);
      if (url.endsWith("/pulls/p1/multi-agent-run")) {
        starts.push(JSON.parse(String(init?.body)));
        return start();
      }
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const show = (query: string, repoId = "r1") => {
  m.query = query;
  const tree = () => (
    <Providers>
      <NextIntlClientProvider locale="en" messages={{ common, multiAgent }}>
        <ConfigureRunView repoId={repoId} />
      </NextIntlClientProvider>
    </Providers>
  );
  const view = render(tree());
  return { navigate: (next: string) => ((m.query = next), view.rerender(tree())) };
};
const box = (name: string) => screen.findByRole("checkbox", { name });
const ready = () => waitFor(() => expect(run()).toHaveAttribute("aria-disabled", "false"));

describe("ConfigureRunView", () => {
  it("without a chosen PR mutes step 2 and keeps Run inactive, without a number", async () => {
    show("");
    await screen.findByRole("combobox", { name: "Pull request" });
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(run()).toHaveAccessibleName("Run multi-agent review");
    expect(run()).toHaveAttribute("aria-disabled", "true");
  });

  it("asks for the PR's details before Run becomes active (AC-7)", async () => {
    let answer: (r: Response) => void = () => undefined;
    detail = () => new Promise<Response>((resolve) => (answer = resolve));
    const { navigate } = show("");
    fireEvent.click(await screen.findByRole("combobox", { name: "Pull request" }));
    fireEvent.click(screen.getByRole("option", { name: "#482 · Add rate limiting" }));
    expect(m.replace).toHaveBeenCalledWith("/repos/r1/multi-agent/new?pr=482");
    navigate("pr=482");

    expect(await screen.findByText("Loading the pull request…")).toBeInTheDocument();
    await box("Security");
    expect(run()).toHaveAttribute("aria-disabled", "true");
    expect(requested).toContain("/pulls/p1");
    answer(json({ id: "p1", files: [{ path: "a.ts", patch: "+x" }] }));
    await ready();
  });

  it("starts one run with exactly the checked agents and opens it (AC-2, AC-3)", async () => {
    show("pr=482");
    expect(await box("Security")).toBeChecked();
    expect(screen.getByText("Flags secrets")).toBeInTheDocument();
    expect(screen.getAllByText("No description")).toHaveLength(2);
    await ready();
    fireEvent.click(run());
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/repos/r1/multi-agent/m1"));
    expect(starts).toEqual([{ agent_ids: ["a1", "a2"] }]);
  });

  it("shows a rejected start in place, without a toast, with the selection kept (AC-4)", async () => {
    start = () => json({ error: { code: "no_diff", message: "no diff" } }, 422);
    show("pr=482");
    fireEvent.click(await box("Performance"));
    await ready();
    fireEvent.click(run());
    expect(await screen.findByRole("alert")).toHaveTextContent("This pull request has no diff to review.");
    expect(await box("Security")).toBeChecked();
    expect(await box("Performance")).not.toBeChecked();
    expect(m.error).not.toHaveBeenCalled();
  });

  it("totals the checked agents and names those without history (AC-11, AC-12)", async () => {
    show("pr=482");
    expect(await screen.findByText("≈ 8.2s · $0.1100 · from past runs")).toBeInTheDocument();
    fireEvent.click(await box("Tests"));
    expect(screen.getByText("≈ 8.2s · $0.1100 · from past runs · no history for 1 agent")).toBeInTheDocument();
    fireEvent.click(await box("Security"));
    fireEvent.click(await box("Tests"));
    expect(screen.getByText("≈ 7.4s · $0.0500 · from past runs")).toBeInTheDocument();
  });

  it("Clear and Select all act on the enabled agents; nothing checked names the reason (AC-5)", async () => {
    show("pr=482");
    await box("Security");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Choose at least one agent")).toBeInTheDocument();
    expect(run()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(await box("Security")).toBeChecked();
    expect(await box("Tests")).not.toBeChecked();
  });

  it("without a diff shows the notice and sends nothing (AC-8)", async () => {
    detail = async () => json({ id: "p1", files: [{ path: "logo.png", patch: null }] });
    show("pr=482");
    expect(await screen.findByText("This pull request has no diff to review.")).toBeInTheDocument();
    await box("Security");
    expect(run()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(run());
    expect(starts).toEqual([]);
  });

  it("takes the PR and the agents from the address and leaves unknown ids out (AC-74)", async () => {
    show("pr=482&agents=a1,gone");
    expect(await box("Security")).toBeChecked();
    expect(await box("Performance")).not.toBeChecked();
    expect(screen.getByRole("combobox", { name: "Pull request" })).toHaveValue("#482 · Add rate limiting");
    expect(run()).toHaveAccessibleName("Run multi-agent review (1)");
  });

  it("chooses nothing for a PR of the address that is not in the list", async () => {
    show("pr=999");
    await screen.findByRole("combobox", { name: "Pull request" });
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
  });

  it("shows the repository-not-found state for an unknown repository", async () => {
    show("", "nope");
    expect(await screen.findByText("No repo selected")).toBeInTheDocument();
  });
});
