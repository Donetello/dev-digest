import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDocument, ContextDocumentDetail, ContextDocumentList } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/context.json";
import common from "../../../../../../../messages/en/common.json";

const nav = vi.hoisted(() => ({ replace: vi.fn(), path: null as string | null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
  usePathname: () => "/repos/r1/context",
  useSearchParams: () => new URLSearchParams(nav.path ? { path: nav.path } : {}),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
const repo = vi.hoisted(() => ({ notFound: false }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/api", default_branch: "main" } }),
  useRepoNotFound: () => repo.notFound,
}));

import { ProjectContextView } from "./ProjectContextView";

const doc = (path: string, tokens: number | null = 210, over: Partial<ContextDocument> = {}): ContextDocument => ({
  path,
  source: path.split("/")[0] as ContextDocument["source"],
  state: "ok",
  tokens,
  used_by: 3,
  ...over,
});
const detail = (d: ContextDocument, content: string | null): ContextDocumentDetail => ({ ...d, content });

const LIST = (documents: ContextDocument[], over: Partial<ContextDocumentList> = {}): ContextDocumentList => ({
  status: "ready",
  commit: "807353b1234",
  documents,
  tokens_total: 3400,
  ...over,
});
const API = doc("specs/public-api.md");
const ARCH = doc("docs/architecture.md", 1200);
const TEXT = "# Public API\n\nfirst line\n\nlast line";

type Route = () => Response | object | Promise<Response | object>;
function stub(routes: Record<string, Route>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = `${init?.method ?? "GET"} ${u.pathname}`;
      calls.push(key + (u.search ? `?${decodeURIComponent(u.search.slice(1))}` : ""));
      const route = routes[key];
      if (!route) return new Response(JSON.stringify({ error: { message: "no route" } }), { status: 404 });
      const out = await route();
      return out instanceof Response ? out : Response.json(out);
    }),
  );
  return calls;
}

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context: messages, common }}>
        <ProjectContextView repoId="r1" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const indexState = (updatedAt = "t1") => ({
  status: "full",
  filesIndexed: 1,
  filesSkipped: 0,
  lastIndexedSha: "s",
  updatedAt,
});

beforeEach(() => {
  nav.path = null;
  repo.notFound = false;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ProjectContextView", () => {
  it("shows the first document when the address has no path, with the footer and the header", async () => {
    stub({
      "GET /repos/r1/context": () => LIST([API, ARCH]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
    });
    renderView();
    expect(await screen.findByText("last line")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "specs/public-api.md" })).toBeInTheDocument();
    expect(screen.getByText("Used by 3 agents")).toBeInTheDocument();
    expect(screen.getByText("≈ 210 tokens")).toBeInTheDocument();
    expect(screen.getByText("Indexed: 2 files · 3.4K tokens total")).toBeInTheDocument();
    expect(screen.getByText("at commit 807353b")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /public-api\.md/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /architecture\.md/ })).not.toHaveAttribute("aria-current");
  });

  it("writes the encoded path into the address on a click, and shows what the address names", async () => {
    const calls = stub({
      "GET /repos/r1/context": () => LIST([API, ARCH]),
      "GET /repos/r1/context/document": () => detail(ARCH, "# Arch\n\nonly line"),
    });
    nav.path = "docs/architecture.md";
    renderView();
    expect(await screen.findByText("only line")).toBeInTheDocument();
    expect(calls).toContain("GET /repos/r1/context/document?path=docs/architecture.md");
    fireEvent.click(screen.getByRole("button", { name: /public-api\.md/ }));
    expect(nav.replace).toHaveBeenCalledWith("/repos/r1/context?path=specs%2Fpublic-api.md");
  });

  it("says a path that is not in the list is gone, without asking for it", async () => {
    nav.path = "specs/gone.md";
    const calls = stub({ "GET /repos/r1/context": () => LIST([API]) });
    renderView();
    expect(await screen.findByText(messages.document.gone)).toBeInTheDocument();
    expect(calls.some((c) => c.includes("/context/document"))).toBe(false);
  });

  it("filters by path, announces the count, and clears the filter", async () => {
    stub({
      "GET /repos/r1/context": () => LIST([API, ARCH]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
    });
    renderView();
    const field = await screen.findByRole("searchbox", { name: "Filter documents" });
    fireEvent.change(field, { target: { value: "arch" } });
    expect(screen.queryByRole("button", { name: /public-api\.md/ })).toBeNull();
    expect(screen.getByText("1 document shown")).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "zzz" } });
    expect(screen.getByText("No documents match “zzz”.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(screen.getByRole("button", { name: /public-api\.md/ })).toBeInTheDocument();
    expect(field).toHaveValue("");
  });

  it("re-index: a sync that adds a document shows it, and the button is aria-disabled while it runs", async () => {
    let synced = false;
    const calls = stub({
      "GET /repos/r1/context": () => LIST(synced ? [API, doc("specs/new.md", 40)] : [API]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
      "GET /repos/r1/index-state": () => indexState(synced ? "t2" : "t1"),
      "POST /repos/r1/resync": () => {
        synced = true;
        return { status: "accepted" };
      },
    });
    renderView();
    await screen.findByText("last line");
    await waitFor(() => expect(calls).toContain("GET /repos/r1/index-state"));
    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    const running = await screen.findByRole("button", { name: "Re-indexing…" });
    expect(running).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(running);
    expect(calls.filter((c) => c === "POST /repos/r1/resync")).toHaveLength(1);
    expect(await screen.findByRole("button", { name: /new\.md/ }, { timeout: 5000 })).toBeInTheDocument();
    expect(await screen.findByText("Re-indexing finished.")).toBeInTheDocument();
  });

  it("CR-1: a sync that ends under a typed filter is announced, and the next filter change shows the count again", async () => {
    let synced = false;
    stub({
      "GET /repos/r1/context": () => LIST(synced ? [API, ARCH] : [API]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
      "GET /repos/r1/index-state": () => indexState(synced ? "t2" : "t1"),
      "POST /repos/r1/resync": () => {
        synced = true;
        return { status: "accepted" };
      },
    });
    renderView();
    await screen.findByText("last line");
    await new Promise((r) => setTimeout(r, 50));
    const field = screen.getByRole("searchbox", { name: "Filter documents" });
    fireEvent.change(field, { target: { value: "spec" } });
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    const status = screen.getAllByRole("status")[0]!;
    await waitFor(() => expect(status).toHaveTextContent("Re-indexing finished."), { timeout: 5000 });
    fireEvent.change(field, { target: { value: "specs" } });
    expect(status).toHaveTextContent("1 document shown");
    expect(status).not.toHaveTextContent("Re-indexing finished.");
  });

  it("D-4: the header of an unreadable document shows a dash, an empty file keeps 0 tokens", async () => {
    const BIG = doc("specs/big.md", null, { state: "too_large" });
    const EMPTY = doc("specs/empty.md", 0);
    nav.path = "specs/big.md";
    stub({
      "GET /repos/r1/context": () => LIST([BIG, EMPTY]),
      "GET /repos/r1/context/document": () => detail(BIG, null),
    });
    const view = renderView();
    const pane = await screen.findByRole("region", { name: "specs/big.md" });
    await waitFor(() => expect(pane).toHaveTextContent("≈ — tokens"));
    expect(pane).not.toHaveTextContent("≈ 0 tokens");
    view.unmount();
    cleanup();
    nav.path = "specs/empty.md";
    stub({
      "GET /repos/r1/context": () => LIST([BIG, EMPTY]),
      "GET /repos/r1/context/document": () => detail(EMPTY, ""),
    });
    renderView();
    const empty = await screen.findByRole("region", { name: "specs/empty.md" });
    await waitFor(() => expect(empty).toHaveTextContent("≈ 0 tokens"));
  });

  it("warns when the sync does not end in 120 s, and reads the list once more", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = stub({
      "GET /repos/r1/context": () => LIST([API]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
      "GET /repos/r1/index-state": () => indexState("t1"),
      "POST /repos/r1/resync": () => ({ status: "accepted" }),
    });
    renderView();
    await screen.findByText("last line");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    fireEvent.click(screen.getByRole("button", { name: "Re-index" }));
    const before = calls.filter((c) => c === "GET /repos/r1/context").length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_500);
    });
    expect(screen.getByText(messages.reindexTimeout)).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c === "GET /repos/r1/context").length).toBeGreaterThan(before));
  });
});

describe("ProjectContextView states", () => {
  it("loading: placeholders", () => {
    stub({ "GET /repos/r1/context": () => new Promise<Response>(() => {}) as never });
    renderView();
    expect(screen.getAllByLabelText("Loading documents").length).toBeGreaterThan(0);
  });

  it("no documents: the texts and a Re-index button", async () => {
    stub({ "GET /repos/r1/context": () => LIST([], { commit: "abc1234", tokens_total: 0 }) });
    renderView();
    expect(await screen.findByText("No documents found")).toBeInTheDocument();
    expect(screen.getByText(messages.empty.body)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Re-index" })).toHaveLength(2);
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("not cloned: the texts, and Re-index cannot be pressed", async () => {
    const calls = stub({
      "GET /repos/r1/context": () => LIST([], { status: "not_cloned", commit: null, tokens_total: 0 }),
    });
    renderView();
    expect(await screen.findByText("The repository is not cloned yet")).toBeInTheDocument();
    expect(screen.getByText("Documents appear here as soon as cloning finishes.")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Re-index" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("list failed: the error with Retry reads the list again", async () => {
    let fail = true;
    const calls = stub({
      "GET /repos/r1/context": () => (fail ? new Response("{}", { status: 500 }) : LIST([API])),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
    });
    renderView();
    expect(await screen.findByText("Couldn’t load documents")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("last line")).toBeInTheDocument();
    expect(calls.filter((c) => c === "GET /repos/r1/context")).toHaveLength(2);
  });

  it("one document failed: the error on the right, the list stays", async () => {
    stub({
      "GET /repos/r1/context": () => LIST([API]),
      "GET /repos/r1/context/document": () => new Response("{}", { status: 500 }),
    });
    renderView();
    expect(await screen.findByText("Couldn’t load this document")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /public-api\.md/ })).toBeInTheDocument();
  });

  it("too large, unreadable and empty documents: their own texts; flagged rows show a label and a dash", async () => {
    const big = doc("docs/big.md", null, { state: "too_large" });
    const bad = doc("docs/bad.md", null, { state: "unreadable" });
    const blank = doc("docs/blank.md", 0);
    const details: Record<string, ContextDocumentDetail> = {
      "docs/big.md": detail(big, null),
      "docs/bad.md": detail(bad, null),
      "docs/blank.md": detail(blank, ""),
    };
    stub({ "GET /repos/r1/context": () => LIST([big, bad, blank]) });
    for (const [path, text] of [
      ["docs/big.md", messages.document.tooLarge],
      ["docs/bad.md", messages.document.unreadable],
      ["docs/blank.md", messages.document.emptyFile],
    ] as const) {
      cleanup();
      nav.path = path;
      stub({
        "GET /repos/r1/context": () => LIST([big, bad, blank]),
        "GET /repos/r1/context/document": () => details[path]!,
      });
      renderView();
      expect(await screen.findByText(text)).toBeInTheDocument();
    }
    const row = screen.getByRole("button", { name: /big\.md/ });
    expect(within(row).getByText("too large")).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /bad\.md/ })).getByText("unreadable")).toBeInTheDocument();
  });

  it("unknown repository: the usual no-repo-selected state", () => {
    repo.notFound = true;
    stub({});
    renderView();
    expect(screen.getByText(common.repoNotFound.title)).toBeInTheDocument();
  });

  it("has no edit controls", async () => {
    stub({
      "GET /repos/r1/context": () => LIST([API]),
      "GET /repos/r1/context/document": () => detail(API, TEXT),
    });
    renderView();
    await screen.findByText("last line");
    expect(screen.queryByRole("button", { name: /edit|save/i })).toBeNull();
  });
});
