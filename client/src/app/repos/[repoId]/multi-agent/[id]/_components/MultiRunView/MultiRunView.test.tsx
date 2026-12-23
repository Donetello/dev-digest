/**
 * The results page against a stubbed fetch, with the real `Providers`, so "no toast" means no toast.
 * The shell is replaced: it is not part of this screen. `router.replace` changes the address that
 * `useSearchParams` reads.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MultiAgentRun } from "@devdigest/shared";
import common from "../../../../../../../../messages/en/common.json";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import runs from "../../../../../../../../messages/en/runs.json";
import { Providers } from "@/lib/providers";
import { column, finding, multiRun } from "../test-fixtures";

const m = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { query: "" };
  return {
    state,
    listeners,
    push: vi.fn(),
    error: vi.fn(),
    replace: vi.fn((href: string) => {
      state.query = href.split("?")[1] ?? "";
      listeners.forEach((l) => l());
    }),
  };
});
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useRouter: () => ({ push: m.push, replace: m.replace }),
    usePathname: () => "/repos/r1/multi-agent/m1",
    useSearchParams: () => {
      const query = useSyncExternalStore(
        (l) => (m.listeners.add(l), () => m.listeners.delete(l)),
        () => m.state.query,
      );
      return new URLSearchParams(query);
    },
  };
});
vi.mock("@/lib/toast", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/toast")>();
  return { ...actual, notify: { ...actual.notify, error: m.error } };
});
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

import { MultiRunView } from "./MultiRunView";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const failure = (status: number) => json({ error: { code: "x", message: "boom" } }, status);

const PULLS = [{ id: "p1", number: 482, title: "Add rate limiting", head_sha: "a1b2c3d4e5f6" }];

/** Answers of GET /multi-agent-runs/m1, one per request; the last one repeats. */
let answers: (() => Response)[] = [];
let pulls: unknown[] = PULLS;
let requested: string[] = [];
const serve = (...list: (MultiAgentRun | number)[]) => {
  answers = list.map((a) => () => (typeof a === "number" ? failure(a) : json(a)));
};

beforeEach(() => {
  m.state.query = "";
  pulls = PULLS;
  requested = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = new URL(url).pathname;
      requested.push(path);
      if (path === "/repos") return json([{ id: "r1", full_name: "acme/api" }]);
      if (path === "/repos/r1/pulls") return json(pulls);
      if (path === "/multi-agent-runs/m1") return (answers.length > 1 ? answers.shift()! : answers[0]!)();
      return json([]);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const show = (repoId = "r1") =>
  render(
    <Providers>
      <NextIntlClientProvider locale="en" messages={{ common, multiAgent, prReview, runs }}>
        <MultiRunView repoId={repoId} runId="m1" />
      </NextIntlClientProvider>
    </Providers>,
  );

const WAIT = { timeout: 6000 };

describe("MultiRunView", () => {
  it("AC-30: a poll brings a failed agent: its text in the column, the change announced, no toast", async () => {
    const running = column("r2", "Performance", { status: "running", phase: "reviewing", findings: null });
    const first = column("r1", "Security");
    serve(
      multiRun([first, running]),
      multiRun([first, { ...running, status: "failed", phase: null, error: "Provider is down" }]),
    );
    show();
    expect(await screen.findByText("Reviewing the diff…", {}, WAIT)).toBeInTheDocument();
    expect(await screen.findByText("Provider is down", {}, WAIT)).toBeInTheDocument();
    const announced = screen.getAllByRole("status").filter((e) => e.textContent === "Performance: failed");
    expect(announced).toHaveLength(1);
    expect(m.error).not.toHaveBeenCalled();
    // The page opens no live stream: jsdom has no EventSource, so opening one would have thrown.
  }, 15_000);

  it("AC-70: shows that the head changed when the PR list has another head, over the same columns", async () => {
    serve(
      multiRun([
        column("r1", "Security", { findings: [finding("f1")] }),
        column("r2", "Performance", { status: "failed", error: "Provider is down", findings: null }),
      ]),
    );
    /** What the reader sees and can press in each column, once the PR list has arrived. */
    const columnsOnceLoaded = async () => {
      expect(await screen.findByRole("link", { name: "#482 Add rate limiting" }, WAIT)).toBeInTheDocument();
      return ["Security", "Performance"].map((name) => {
        const region = screen.getByRole("region", { name });
        return {
          text: region.textContent,
          actions: within(region)
            .getAllByRole("button")
            .map((b) => b.textContent),
        };
      });
    };

    show();
    const unchanged = await columnsOnceLoaded();
    expect(screen.queryByText("PR head changed since this run")).toBeNull();
    cleanup();

    pulls = [{ ...PULLS[0], head_sha: "ffff" }];
    show();
    const changed = await columnsOnceLoaded();
    expect(screen.getByText("PR head changed since this run")).toBeInTheDocument();
    expect(changed).toEqual(unchanged);
    expect(changed[0]!.text).toContain("Title f1");
    expect(changed[0]!.actions).toEqual([expect.stringContaining("Title f1"), "View trace"]);
    expect(changed[1]!.text).toContain("Provider is down");
    expect(changed[1]!.actions).toEqual(["View trace"]);
  });

  it("a press on a finding opens it in Tabs, and View trace is kept in the address", async () => {
    serve(multiRun([column("r1", "Security", { findings: [finding("f1")] })]));
    show();
    fireEvent.click(await screen.findByRole("button", { name: "View trace" }, WAIT));
    expect(m.replace).toHaveBeenLastCalledWith("/repos/r1/multi-agent/m1?trace=r1", { scroll: false });
    act(() => m.replace("/repos/r1/multi-agent/m1"));
    fireEvent.click(screen.getByRole("button", { name: /Title f1/ }));
    expect(m.replace).toHaveBeenLastCalledWith("/repos/r1/multi-agent/m1?view=tabs&agent=r1&finding=f1", {
      scroll: false,
    });
  });

  it("says when the run does not exist and offers a new review without a chosen PR", async () => {
    serve(404);
    show();
    expect(await screen.findByText("This multi-agent run was not found", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start new review" }));
    expect(m.push).toHaveBeenCalledWith("/repos/r1/multi-agent/new");
  });

  it("offers Retry when the run could not be loaded", async () => {
    serve(500, 500, multiRun([column("r1", "Security")]));
    show();
    expect(await screen.findByText("Couldn't load this multi-agent run", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("region", { name: "Security" }, WAIT)).toBeInTheDocument();
  }, 15_000);

  it("keeps the shown data when a refresh fails", async () => {
    const running = column("r1", "Security", { status: "running", phase: "reviewing", findings: null });
    serve(multiRun([running]), 500);
    show();
    expect(
      await screen.findByText("Couldn't refresh. Showing the last known state.", {}, { timeout: 8000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Security" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(m.error).not.toHaveBeenCalled();
  }, 15_000);

  it("says when all agent runs were deleted and keeps the PR for the new review", async () => {
    serve(multiRun([]));
    show();
    expect(await screen.findByText("The results of this run were deleted", {}, WAIT)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start new review" }));
    expect(m.push).toHaveBeenCalledWith("/repos/r1/multi-agent/new?pr=482");
  });

  it("an unknown repository shows the repository-not-found state", async () => {
    serve(multiRun([column("r1", "Security")]));
    show("other");
    expect(await screen.findByText(common.repoNotFound.title, {}, WAIT)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Security" })).toBeNull();
  });
});
