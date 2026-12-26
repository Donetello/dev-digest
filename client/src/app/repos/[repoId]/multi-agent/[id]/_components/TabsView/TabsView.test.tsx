/**
 * Tabs and the trace drawer on the results page, against a stubbed fetch with the real `Providers`.
 * The shell is replaced; `router.replace` changes the address that `useSearchParams` reads.
 */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { MultiAgentRun } from "@devdigest/shared";
import common from "../../../../../../../../messages/en/common.json";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import prReview from "../../../../../../../../messages/en/prReview.json";
import runs from "../../../../../../../../messages/en/runs.json";
import { Providers } from "@/lib/providers";
import { column, finding, location, multiRun } from "../test-fixtures";

const m = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { query: "" };
  return {
    state,
    listeners,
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
    useRouter: () => ({ push: vi.fn(), replace: m.replace }),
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

import { MultiRunView } from "../MultiRunView";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const streams: string[] = [];
class FakeEventSource {
  onmessage = null;
  onerror = null;
  constructor(url: string) {
    streams.push(url);
  }
  addEventListener() {}
  close() {}
}

const trace = (reason: string) => ({
  config: { agent: "Security", provider: "openai", model: "gpt-4.1", source: "local" },
  stats: { duration_ms: 8200, tokens_in: 100, tokens_out: 10, cost_usd: 0.06, findings: 0, grounding: "0/0 passed" },
  prompt_assembly: { system: "s", user: "u" },
  tool_calls: [],
  raw_output: "",
  memory_pulled: [],
  specs_read: [],
  log: [{ t: "00.10", kind: "error", msg: reason }],
});

let data: MultiAgentRun;
let posted: string[] = [];
let gone = false;

const twoAgents = (over: Parameters<typeof column>[2] = {}) =>
  multiRun(
    [
      column("r1", "Security", {
        findings: [finding("f1", { severity: "CRITICAL" }), finding("f2")],
        ...over,
      }),
      column("r2", "Performance", { score: 64, findings: [finding("f3")] }),
    ],
    { locations: [location({ groups: [{ finding_ids: ["f1", "f3"] }] })] },
  );

beforeEach(() => {
  m.state.query = "view=tabs";
  data = twoAgents();
  posted = [];
  gone = false;
  streams.length = 0;
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      if (path === "/repos") return json([{ id: "r1", full_name: "acme/api" }]);
      if (path === "/multi-agent-runs/m1") return json(data);
      if (path.endsWith("/trace")) return json(trace("Provider is down"));
      if (init?.method === "POST") {
        posted.push(path);
        if (gone) return json({ error: { code: "not_found", message: "no" } }, 404);
        const [, , id, action] = path.split("/");
        for (const f of data.columns.flatMap((c) => c.findings ?? [])) {
          if (f.id !== id) continue;
          if (action === "accept") f.accepted_at = "2026-12-22T15:00:00Z";
          if (action === "learn") f.learned = true;
        }
        return json({ finding: {} });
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

const show = () =>
  render(
    <Providers>
      <NextIntlClientProvider locale="en" messages={{ common, multiAgent, prReview, runs }}>
        <MultiRunView repoId="r1" runId="m1" />
      </NextIntlClientProvider>
    </Providers>,
  );

const tab = (name: RegExp) => screen.findByRole("tab", { name });
const chevron = (id: string) => screen.getByRole("button", { name: `Details of Title ${id}` });
const card = (id: string) => document.querySelector<HTMLElement>(`[data-finding-id='${id}']`)!;

describe("TabsView", () => {
  it("shows the agent card and opens the first finding", async () => {
    show();
    expect(await tab(/Security 38/)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Summary of Security.")).toBeInTheDocument();
    expect(screen.getByText("28.4s · $0.0060")).toBeInTheDocument();
    expect(chevron("f1")).toHaveAttribute("aria-expanded", "true");
    expect(chevron("f2")).toHaveAttribute("aria-expanded", "false");
    // AC-71: the file link names the commit of the run.
    expect(await within(card("f1")).findByRole("link", { name: "src/config.ts:12" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/blob/a1b2c3d4e5f6/src/config.ts#L12",
    );
    // "Also" stands under the card, not inside it.
    const also = screen.getByText("Also: Performance");
    expect(card("f1").contains(also)).toBe(false);
  });

  it("moves between the tabs with the arrow keys", async () => {
    show();
    fireEvent.keyDown(await tab(/Security/), { key: "ArrowRight" });
    expect(await tab(/Performance 64/)).toHaveAttribute("aria-selected", "true");
    expect(await tab(/Performance/)).toHaveFocus();
    expect(chevron("f3")).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(await tab(/Performance/), { key: "ArrowRight" });
    expect(await tab(/Security/)).toHaveAttribute("aria-selected", "true");
  });

  it("AC-32: the address gives the same state after a new render", async () => {
    m.state.query = "view=tabs&agent=r2&trace=r2";
    for (let i = 0; i < 2; i++) {
      show();
      expect(await tab(/Performance/)).toHaveAttribute("aria-selected", "true");
      expect(await screen.findByText("Agent run · Performance · PR #482")).toBeInTheDocument();
      cleanup();
    }
  });

  it("a finding pressed in Columns is open in Tabs", async () => {
    m.state.query = "";
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Title f2/ }));
    expect(chevron("f2")).toHaveAttribute("aria-expanded", "true");
    expect(chevron("f1")).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the first card when the finding of the address does not exist", async () => {
    m.state.query = "view=tabs&finding=nope";
    show();
    await tab(/Security/);
    expect(chevron("f1")).toHaveAttribute("aria-expanded", "true");
  });

  it("Accept changes only its finding", async () => {
    show();
    await tab(/Security/);
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(await within(card("f1")).findByText("Accepted")).toBeInTheDocument();
    expect(within(card("f2")).queryByText("Accepted")).toBeNull();
    expect(posted).toEqual(["/findings/f1/accept"]);
  });

  it("Learn says Learned, also after a new load", async () => {
    show();
    await tab(/Security/);
    fireEvent.click(screen.getByRole("button", { name: "Learn" }));
    expect(await screen.findByRole("button", { name: "Learned" })).toBeInTheDocument();
    expect(posted).toEqual(["/findings/f1/learn"]);
    cleanup();
    show();
    expect(await screen.findByRole("button", { name: "Learned" })).toBeInTheDocument();
  });

  it("a finding that is gone raises one toast and leaves the card as it was", async () => {
    gone = true;
    show();
    await tab(/Security/);
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(m.error).toHaveBeenCalledTimes(1));
    expect(m.error).toHaveBeenCalledWith("This finding no longer exists.");
    expect(within(card("f1")).queryByText("Accepted")).toBeNull();
  });

  it("AC-31: a running agent has a live log, Stop run and exactly one stream", async () => {
    data = twoAgents({ status: "running", phase: "reviewing", findings: null, score: null });
    show();
    expect(await screen.findByText("Reviewing the diff…")).toBeInTheDocument();
    expect(streams).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "View trace" }));
    expect(await screen.findByRole("button", { name: "Stop run" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Filter log…")).toBeInTheDocument();
    expect(streams).toHaveLength(1);
    expect(streams[0]).toContain("/runs/r1/events");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["done", null],
    ["failed", "Provider is down"],
    ["cancelled", "Run cancelled by user"],
    ["failed", "Timed out after 10 minutes"],
  ] as const)("AC-31: a %s agent shows the stored log with its reason, without a stream", async (status, reason) => {
    data = twoAgents({ status, error: reason, findings: status === "done" ? [] : null });
    vi.mocked(fetch).mockImplementation(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/repos") return json([{ id: "r1", full_name: "acme/api" }]);
      if (path === "/multi-agent-runs/m1") return json(data);
      if (path.endsWith("/trace")) return json(trace(reason ?? "Citation grounding: 0/0 passed"));
      return json([]);
    });
    show();
    fireEvent.click(await screen.findByRole("button", { name: "View trace" }));
    const drawer = await screen.findByRole("dialog");
    fireEvent.click(within(drawer).getByText("log"));
    expect(await within(drawer).findByText(reason ?? "Citation grounding: 0/0 passed")).toBeInTheDocument();
    expect(within(drawer).queryByRole("button", { name: "Stop run" })).toBeNull();
    expect(streams).toHaveLength(0);
  });
});
