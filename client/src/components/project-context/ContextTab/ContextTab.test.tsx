import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, createEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AgentContext, ContextDocument, ContextDocumentList } from "@devdigest/shared";
import messages from "../../../../messages/en/context.json";
import { ToastProvider } from "@/lib/toast";

const push = vi.hoisted(() => vi.fn());
const repoState = vi.hoisted(() => ({
  value: { activeRepo: { id: "r1", full_name: "acme/api" }, reposLoaded: true } as {
    activeRepo: { id: string; full_name: string } | null;
    reposLoaded: boolean;
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => repoState.value }));

import { ContextTab } from "./ContextTab";

const doc = (path: string, tokens: number | null = 100, over: Partial<ContextDocument> = {}): ContextDocument => ({
  path,
  source: path.split("/")[0] as ContextDocument["source"],
  state: "ok",
  tokens,
  used_by: 1,
  ...over,
});
const A = doc("specs/a.md", 180);
const B = doc("specs/b.md", 50);
const C = doc("docs/c.md", 1200);
const BIG = doc("docs/big.md", null, { state: "too_large" });

const list = (documents: ContextDocument[], over: Partial<ContextDocumentList> = {}): ContextDocumentList => ({
  status: "ready",
  commit: "abc1234",
  documents,
  tokens_total: 0,
  ...over,
});
const ctx = (paths: string[], over: Partial<AgentContext> = {}): AgentContext => ({
  attached: paths.map((path) => ({ path, state: "ok", tokens: 10 })),
  tokens_total: paths.length * 10,
  inherited: [],
  ...over,
});

interface Server {
  list: ContextDocumentList;
  context: AgentContext;
  putStatus: number;
  puts: { repo_id: string; paths: string[] }[];
  detail: Record<string, unknown>;
}
let server: Server;
function stubApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = `${init?.method ?? "GET"} ${u.pathname}`;
      if (key === "GET /repos/r1/context") return Response.json(server.list);
      if (key === "GET /repos/r1/context/document") {
        const d = server.detail[u.searchParams.get("path") ?? ""];
        return d ? Response.json(d) : new Response("{}", { status: 404 });
      }
      if (key === "GET /agents/a1/context") return Response.json(server.context);
      if (key === "PUT /agents/a1/context") {
        const body = JSON.parse(String(init?.body)) as { repo_id: string; paths: string[] };
        server.puts.push(body);
        if (server.putStatus !== 200) return new Response(JSON.stringify({ error: { message: "no" } }), { status: server.putStatus });
        server.context = ctx(body.paths, { inherited: server.context.inherited, tokens_total: 777 });
        return Response.json(server.context);
      }
      return new Response("{}", { status: 404 });
    }),
  );
}

function renderTab(hint?: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context: messages }}>
        <ToastProvider>
          <ContextTab
            owner={{ kind: "agent", id: "a1" }}
            title="Project context"
            intro={(name) => `Documents of ${name}.`}
            badge={(n, m) => `${n} of ${m} attached`}
            hint={hint}
          />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const box = (path: string) => screen.getByRole("checkbox", { name: `Attach ${path}` });
const rowPaths = () =>
  within(screen.getByRole("list", { name: "Project context" }))
    .getAllByRole("listitem")
    .map((li) => within(li).getByRole("checkbox").getAttribute("aria-label")?.replace("Attach ", ""));

beforeEach(() => {
  repoState.value = { activeRepo: { id: "r1", full_name: "acme/api" }, reposLoaded: true };
  server = { list: list([A, B, C, BIG]), context: ctx(["specs/a.md"]), putStatus: 200, puts: [], detail: {} };
  stubApi();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ContextTab", () => {
  it("names the repository, counts attached ones and lists them first", async () => {
    renderTab();
    expect(await screen.findByText("Documents of acme/api.")).toBeInTheDocument();
    expect(screen.getByText("1 of 4 attached")).toBeInTheDocument();
    expect(rowPaths()).toEqual(["specs/a.md", "specs/b.md", "docs/c.md", "docs/big.md"]);
    expect(box("specs/a.md")).toBeChecked();
    expect(box("docs/big.md")).toBeDisabled();
    expect(screen.getByText("Injected as an untrusted block (## Project context) into every run.")).toBeInTheDocument();
  });

  it("check and uncheck send the whole set with the repository", async () => {
    renderTab();
    await screen.findByText("1 of 4 attached");
    fireEvent.click(box("docs/c.md"));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toEqual({ repo_id: "r1", paths: ["specs/a.md", "docs/c.md"] });
    await waitFor(() => expect(screen.getByText("2 of 4 attached")).toBeInTheDocument());
    fireEvent.click(box("specs/a.md"));
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]!.paths).toEqual(["docs/c.md"]);
  });

  it("moves an attached row by button and by drag", async () => {
    server.context = ctx(["specs/a.md", "specs/b.md", "docs/c.md"]);
    renderTab();
    await screen.findByText("3 of 4 attached");
    fireEvent.click(screen.getByRole("button", { name: "Move specs/a.md down" }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]!.paths).toEqual(["specs/b.md", "specs/a.md", "docs/c.md"]);
    expect(screen.getByRole("button", { name: "Move specs/b.md up" })).toHaveAttribute("aria-disabled", "true");

    const li = (path: string) => box(path).closest("li")!;
    const dt = { setData: vi.fn() };
    const start = createEvent.dragStart(li("docs/c.md"));
    Object.defineProperty(start, "dataTransfer", { value: dt });
    fireEvent(li("docs/c.md"), start);
    fireEvent.drop(li("specs/b.md"));
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]!.paths).toEqual(["docs/c.md", "specs/b.md", "specs/a.md"]);
  });

  it("a failed save puts the box back and shows one toast", async () => {
    server.putStatus = 422;
    renderTab();
    await screen.findByText("1 of 4 attached");
    fireEvent.click(box("specs/b.md"));
    expect(await screen.findByText("Could not save the attached documents.")).toBeInTheDocument();
    await waitFor(() => expect(box("specs/b.md")).not.toBeChecked());
    expect(screen.getAllByText("Could not save the attached documents.")).toHaveLength(1);
  });

  it("a missing document stays, shows its label and a dash, has no Preview, and can be unchecked", async () => {
    server.context = {
      ...ctx(["specs/a.md"]),
      attached: [
        { path: "specs/a.md", state: "ok", tokens: 180 },
        { path: "specs/old.md", state: "missing", tokens: null },
      ],
    };
    renderTab();
    await screen.findByText("2 of 4 attached");
    const row = box("specs/old.md").closest("li")!;
    expect(within(row).getByText("missing")).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /Preview/ })).toBeNull();
    fireEvent.click(box("specs/old.md"));
    await waitFor(() => expect(server.puts[0]!.paths).toEqual(["specs/a.md"]));
  });

  it("another active repository shows its documents", async () => {
    repoState.value = { activeRepo: { id: "r2", full_name: "acme/other" }, reposLoaded: true };
    const fetchMock = vi.fn(async (url: string) => {
      const p = new URL(url);
      if (p.pathname === "/repos/r2/context") return Response.json(list([doc("specs/z.md")]));
      if (p.pathname === "/agents/a1/context") return Response.json(ctx([]));
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderTab();
    expect(await screen.findByText("Documents of acme/other.")).toBeInTheDocument();
    expect(box("specs/z.md")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("repo_id=r2"))).toBe(true);
  });

  it("From skills: two skill names, no checkbox, own total", async () => {
    server.context = ctx(["specs/a.md"], {
      inherited: [{ path: "docs/c.md", state: "ok", tokens: 1200, skills: ["api-contract", "style"] }],
    });
    renderTab();
    await screen.findByText("1 of 4 attached");
    const group = screen.getByRole("list", { name: "From skills" });
    expect(within(group).getByText(/via api-contract, style/)).toBeInTheDocument();
    expect(within(group).queryByRole("checkbox")).toBeNull();
    expect(within(group).getByRole("button", { name: "Preview docs/c.md" })).toBeInTheDocument();
  });

  it("D-2: ↑/↓ at the end of the list stay focusable and ignore presses", async () => {
    server.context = ctx(["specs/a.md", "specs/b.md"]);
    renderTab();
    await screen.findByText("2 of 4 attached");
    const down = screen.getByRole("button", { name: "Move specs/b.md down" });
    down.focus();
    expect(down).not.toBeDisabled();
    expect(down).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(down);
    expect(document.activeElement).toBe(down);
    const up = screen.getByRole("button", { name: "Move specs/a.md up" });
    expect(up).not.toBeDisabled();
    fireEvent.click(up);
    await new Promise((r) => setTimeout(r, 30));
    expect(server.puts).toHaveLength(0);
  });

  it("D-3: the over-cap badge text is not the bare --crit (4.27:1 in the light theme)", async () => {
    server.context = ctx(["specs/a.md"], { tokens_total: 4001 });
    renderTab();
    const badge = await screen.findByText("over 4K soft cap");
    const color = (badge.closest("span[style*='color']") as HTMLElement).style.color;
    expect(color).toContain("color-mix");
    expect(color).toContain("--text-primary");
  });

  it("the total warns above 4,000 and not at 4,000; the hint stands under it", async () => {
    server.context = ctx(["specs/a.md"], { tokens_total: 4000 });
    const view = renderTab(<span>Sent with each file.</span>);
    expect(await screen.findByText("≈ 4K tokens total")).toBeInTheDocument();
    expect(screen.queryByText("over 4K soft cap")).toBeNull();
    expect(screen.getByText("Sent with each file.")).toBeInTheDocument();
    view.unmount();

    server.context = ctx(["specs/a.md"], { tokens_total: 4001 });
    renderTab();
    expect(await screen.findByText("over 4K soft cap")).toBeInTheDocument();
  });

  it("filter: count, no match with Clear filter, total unchanged", async () => {
    renderTab();
    await screen.findByText("1 of 4 attached");
    const field = screen.getByRole("searchbox", { name: "Filter documents" });
    fireEvent.change(field, { target: { value: "docs/" } });
    expect(screen.getByText("2 documents shown")).toBeInTheDocument();
    fireEvent.change(field, { target: { value: "nothing" } });
    expect(screen.getByText("No documents match “nothing”.")).toBeInTheDocument();
    expect(screen.getByText("≈ 10 tokens total")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filter" }));
    expect(rowPaths()).toHaveLength(4);
  });

  it("states: loading, load failed, no documents, not cloned, nothing attached, no repository", async () => {
    // Nothing attached
    server.context = ctx([]);
    const first = renderTab();
    expect(await screen.findByText("0 of 4 attached")).toBeInTheDocument();
    expect(screen.getByText("≈ 0 tokens total")).toBeInTheDocument();
    first.unmount();

    // No documents: texts stay, an attached missing document stays visible
    server.list = list([]);
    server.context = { ...ctx([]), attached: [{ path: "specs/old.md", state: "missing", tokens: null }] };
    const second = renderTab();
    expect(await screen.findByText("No documents found")).toBeInTheDocument();
    expect(box("specs/old.md")).toBeInTheDocument();
    second.unmount();

    // Not cloned
    server.list = list([], { status: "not_cloned", commit: null });
    server.context = ctx([]);
    const third = renderTab();
    expect(await screen.findByText("The repository is not cloned yet")).toBeInTheDocument();
    third.unmount();

    // Load failed
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const fourth = renderTab();
    expect(await screen.findByText("Couldn’t load documents")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    fourth.unmount();

    // Placeholders until the repositories are known, then the no-repository state
    repoState.value = { activeRepo: null, reposLoaded: false };
    const fifth = renderTab();
    expect(screen.getByLabelText("Loading documents")).toBeInTheDocument();
    fifth.unmount();
    repoState.value = { activeRepo: null, reposLoaded: true };
    renderTab();
    expect(screen.getByText("No repository connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add repository" }));
    expect(push).toHaveBeenCalledWith("/onboarding");
  });
});
