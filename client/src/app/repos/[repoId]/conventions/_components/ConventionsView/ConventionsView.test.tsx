import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionCandidate, ConventionList } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";
import { ToastProvider } from "@/lib/toast";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const repoState = vi.hoisted(() => ({
  repo: { id: "r1", full_name: "acme/payments-api", default_branch: "main" } as { id: string; full_name: string; default_branch: string } | null,
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: repoState.repo }),
  useRepoNotFound: () => false,
}));

import { ConventionsView } from "./ConventionsView";

function cand(id: string, over: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id,
    rule: `rule ${id}`,
    evidence_path: "src/a.ts",
    evidence_snippet: "x",
    confidence: 0.5,
    accepted: false,
    rejected: false,
    category: null,
    evidence_start_line: 3,
    evidence_end_line: 5,
    ...over,
  };
}

type Handler = (init?: RequestInit) => { status?: number; body: unknown };
function stub(routes: Record<string, Handler>) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const h = routes[key] ?? (() => ({ status: 404, body: { error: { message: "no route" } } }));
      const r = h(init);
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
        <ToastProvider>
          <ConventionsView repoId="r1" />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const list = (candidates: ConventionCandidate[], scan?: ConventionList["scan"]): ConventionList => ({
  candidates,
  last_scan_at: null,
  ...(scan ? { scan } : {}),
});

afterEach(() => {
  repoState.repo = { id: "r1", full_name: "acme/payments-api", default_branch: "main" };
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ConventionsView", () => {
  it("empty state offers only Run extraction: no Re-scan, Create skill or Accept all", async () => {
    stub({ "GET /repos/r1/conventions": () => ({ body: list([]) }) });
    renderView();
    expect(await screen.findByText("No conventions extracted yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run extraction" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-scan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Create skill" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Accept all" })).toBeNull();
  });

  it("after a scan the subtitle says how many files were sampled and when", async () => {
    stub({
      "GET /repos/r1/conventions": () => ({ body: { ...list([cand("c1")]), last_scan_at: new Date().toISOString() } }),
      "POST /repos/r1/conventions/extract": () => ({
        body: { ...list([cand("c1")], { proposed: 1, kept: 1, files: 14 }), last_scan_at: new Date().toISOString() },
      }),
    });
    renderView();
    expect(await screen.findByText(/^Last scan /)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    expect(await screen.findByText(/^Detected from 14 sample files · last scan /)).toBeInTheDocument();
  });

  it("Accept all accepts the undecided rules and leaves the rejected one; then it becomes Deselect all", async () => {
    const rows = new Map([
      ["c1", cand("c1")],
      ["c2", cand("c2", { accepted: true })],
      ["c3", cand("c3", { rejected: true })],
      ["c4", cand("c4")],
    ]);
    const calls = stub({
      "GET /repos/r1/conventions": () => ({ body: list([...rows.values()]) }),
      "PATCH /conventions/c1": () => ({ body: rows.set("c1", cand("c1", { accepted: true })).get("c1") }),
      "PATCH /conventions/c4": () => ({ body: rows.set("c4", cand("c4", { accepted: true })).get("c4") }),
      "PATCH /conventions/c2": () => ({ body: rows.set("c2", cand("c2")).get("c2") }),
    });
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    expect(await screen.findByText("3 of 4 accepted")).toBeInTheDocument();
    const patched = calls.filter((c) => c.key.startsWith("PATCH")).map((c) => [c.key, c.body]);
    expect(patched).toEqual([
      ["PATCH /conventions/c1", { decision: "accepted" }],
      ["PATCH /conventions/c4", { decision: "accepted" }],
    ]);
    const deselect = await screen.findByRole("button", { name: "Deselect all" });
    await vi.waitFor(() => expect(deselect).toBeEnabled());
    fireEvent.click(deselect);
    await vi.waitFor(() =>
      expect(calls.filter((c) => c.key.startsWith("PATCH") && (c.body as { decision: string }).decision === "pending")).toHaveLength(3),
    );
    expect(calls.some((c) => c.key === "PATCH /conventions/c3")).toBe(false);
  });

  it("empty state: Run extraction posts and renders the returned rules", async () => {
    const calls = stub({
      "GET /repos/r1/conventions": () => ({ body: list([]) }),
      "POST /repos/r1/conventions/extract": () => ({ body: list([cand("c1")]) }),
    });
    renderView();
    expect(await screen.findByText("No conventions extracted yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    expect(await screen.findByText("rule c1")).toBeInTheDocument();
    expect(calls.some((c) => c.key === "POST /repos/r1/conventions/extract")).toBe(true);
  });

  it("a 409 shows 'Extraction failed' with the server message and keeps the list", async () => {
    stub({
      "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }),
      "POST /repos/r1/conventions/extract": () => ({ status: 409, body: { error: { message: "Scan already running" } } }),
    });
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    expect(await screen.findByText("Extraction failed")).toBeInTheDocument();
    expect(screen.getByText("Scan already running")).toBeInTheDocument();
    expect(screen.getByText("rule c1")).toBeInTheDocument();
  });

  it("Accept sends PATCH {decision:'accepted'}; the counter updates", async () => {
    const calls = stub({
      "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }),
      "PATCH /conventions/c1": () => ({ body: cand("c1", { accepted: true }) }),
    });
    renderView();
    await screen.findByText("rule c1");
    expect(screen.getByText("0 of 1 accepted")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(await screen.findByText("1 of 1 accepted")).toBeInTheDocument();
    expect(calls.find((c) => c.key === "PATCH /conventions/c1")?.body).toEqual({ decision: "accepted" });
  });

  it("editing the rule sends PATCH {rule}", async () => {
    const calls = stub({
      "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }),
      "PATCH /conventions/c1": () => ({ body: cand("c1", { rule: "new rule" }) }),
    });
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rule" }), { target: { value: "new rule" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.queryByRole("textbox", { name: "Rule" })).toBeNull());
    expect(screen.getByText("new rule")).toBeInTheDocument();
    expect(calls.find((c) => c.key === "PATCH /conventions/c1")?.body).toEqual({ rule: "new rule" });
  });

  it("a failed rule save keeps the editor open with the typed text; a later success closes it", async () => {
    let fail = true;
    stub({
      "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }),
      "PATCH /conventions/c1": () =>
        fail ? { status: 500, body: { error: { message: "db down" } } } : { body: cand("c1", { rule: "new rule" }) },
    });
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rule" }), { target: { value: "new rule" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("db down")).toBeInTheDocument();
    expect((screen.getByRole("textbox", { name: "Rule" }) as HTMLTextAreaElement).value).toBe("new rule");
    fail = false;
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.queryByRole("textbox", { name: "Rule" })).toBeNull());
    expect(screen.getByText("new rule")).toBeInTheDocument();
  });

  it("a scan that keeps nothing shows a note, which goes away on the next scan", async () => {
    let scan: ConventionList["scan"] = { proposed: 3, kept: 0, files: 12 };
    stub({
      "GET /repos/r1/conventions": () => ({ body: list([]) }),
      "POST /repos/r1/conventions/extract": () => ({ body: list([], scan) }),
    });
    renderView();
    await screen.findByText("No conventions extracted yet");
    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    expect(await screen.findByText(/proposed 3 conventions.*none were new and verifiable/)).toBeInTheDocument();
    scan = { proposed: 1, kept: 1, files: 12 };
    fireEvent.click(screen.getByRole("button", { name: "Run extraction" }));
    await vi.waitFor(() => expect(screen.queryByText(/none were new and verifiable/)).toBeNull());
  });

  it("a scan where the model proposed nothing says so", async () => {
    stub({
      "GET /repos/r1/conventions": () => ({ body: list([]) }),
      "POST /repos/r1/conventions/extract": () => ({ body: list([], { proposed: 0, kept: 0, files: 12 }) }),
    });
    renderView();
    fireEvent.click(await screen.findByRole("button", { name: "Run extraction" }));
    expect(await screen.findByText(/model proposed no conventions/)).toBeInTheDocument();
  });

  it("without a known repo the heading uses the fallback, never the raw id", async () => {
    repoState.repo = null;
    stub({ "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }) });
    renderView();
    await screen.findByText("rule c1");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Conventions in repo");
    expect(screen.queryByText("r1")).toBeNull();
  });

  it("Create skill is disabled with nothing accepted; with accepted rules the modal body has only them", async () => {
    stub({
      "GET /repos/r1/conventions": () => ({
        body: list([
          cand("c1", { accepted: true }),
          cand("c2", { accepted: true }),
          cand("c3", { rejected: true }),
          cand("c4"),
        ]),
      }),
      "GET /skills": () => ({ body: [] }),
    });
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    const body = (await screen.findByRole("textbox", { name: "Skill body (Markdown)" })) as HTMLTextAreaElement;
    expect(body.value).toContain("rule c1");
    expect(body.value).toContain("rule c2");
    expect(body.value).not.toContain("rule c3");
    expect(body.value).not.toContain("rule c4");
  });

  it("Create skill is disabled when nothing is accepted", async () => {
    stub({ "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }) });
    renderView();
    await screen.findByText("rule c1");
    const create = screen.getByRole("button", { name: "Create skill" });
    expect(create).toBeDisabled();
    fireEvent.click(create);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("deciding card A then card B before A settles leaves both enabled and accepted", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const path = new URL(url).pathname;
        const json = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (init?.method === "PATCH") {
          await gate;
          const id = path.split("/").pop()!;
          return json(cand(id, { accepted: true }));
        }
        return json(list([cand("c1"), cand("c2")]));
      }),
    );
    renderView();
    await screen.findByText("rule c1");
    const accepts = screen.getAllByRole("button", { name: "Accept" });
    fireEvent.click(accepts[0]!);
    fireEvent.click(accepts[1]!);
    release();
    expect(await screen.findByText("2 of 2 accepted")).toBeInTheDocument();
    await vi.waitFor(() => {
      const buttons = screen.getAllByRole("button", { name: "Accepted" });
      expect(buttons).toHaveLength(2);
      for (const b of buttons) expect(b).toBeEnabled();
    });
  });

  it("without a known repo the evidence is not a link", async () => {
    repoState.repo = null;
    stub({ "GET /repos/r1/conventions": () => ({ body: list([cand("c1")]) }) });
    renderView();
    await screen.findByText("rule c1");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("cards are disabled while a scan runs", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const json = (b: unknown) =>
          new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
        if (init?.method === "POST") {
          await gate;
          return json(list([cand("c1")]));
        }
        return json(list([cand("c1")]));
      }),
    );
    renderView();
    await screen.findByText("rule c1");
    fireEvent.click(screen.getByRole("button", { name: "Re-scan" }));
    expect(await screen.findByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Edit rule" })).toBeDisabled();
    release();
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Accept" })).toBeEnabled());
  });
});
