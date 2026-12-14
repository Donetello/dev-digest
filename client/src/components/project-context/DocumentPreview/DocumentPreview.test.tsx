/* DocumentPreview as the Context tab uses it: attach and detach, "Attached through", Escape,
   a click outside, and where the focus goes back to. */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import messages from "../../../../messages/en/context.json";
import { ToastProvider } from "@/lib/toast";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/api" }, reposLoaded: true }),
}));

import { ContextTab } from "../ContextTab";
import { DocumentPreview } from "./DocumentPreview";

const DOC = { path: "specs/a.md", source: "specs", state: "ok", tokens: 180, used_by: 2, content: "# A\n\nbody text" };
let puts: string[][];
let inherited: { path: string; state: string; tokens: number; skills: string[] }[];
let attachedPaths: string[];
let docTokens: number | null;

beforeEach(() => {
  docTokens = 180;
  puts = [];
  inherited = [];
  attachedPaths = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      const key = `${init?.method ?? "GET"} ${u.pathname}`;
      if (key === "GET /repos/r1/context") {
        return Response.json({
          status: "ready",
          commit: "abc",
          tokens_total: 0,
          documents: [{ ...DOC, content: undefined }, { ...DOC, path: "docs/c.md", source: "docs", content: undefined }],
        });
      }
      if (key === "GET /repos/r1/context/document") {
        const path = u.searchParams.get("path");
        return Response.json({ ...DOC, tokens: docTokens, path, content: path === "docs/c.md" ? "# C\n\nskill text" : DOC.content });
      }
      if (key === "GET /agents/a1/context") {
        return Response.json({
          attached: attachedPaths.map((path) => ({ path, state: "ok", tokens: 180 })),
          tokens_total: 0,
          inherited,
        });
      }
      if (key === "PUT /agents/a1/context") {
        const body = JSON.parse(String(init?.body)) as { paths: string[] };
        puts.push(body.paths);
        attachedPaths = body.paths;
        return Response.json({ attached: body.paths.map((path) => ({ path, state: "ok", tokens: 180 })), tokens_total: 0, inherited });
      }
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context: messages }}>
        <ToastProvider>
          <ContextTab
            owner={{ kind: "agent", id: "a1" }}
            title="Project context"
            intro={(n) => n}
            badge={(a, m) => `${a} of ${m}`}
          />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const openPreview = async (path = "specs/a.md") => {
  const button = await screen.findByRole("button", { name: `Preview ${path}` });
  button.focus();
  fireEvent.click(button);
  return button;
};

describe("DocumentPreview in a Context tab", () => {
  it("shows the header and the text, named after the document", async () => {
    renderTab();
    await openPreview();
    const dialog = await screen.findByRole("dialog", { name: "specs/a.md" });
    expect(await screen.findByText("body text")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Used by 2 agents");
    expect(dialog).toHaveTextContent("≈ 180 tokens");
  });

  it("D-4: a document without a token count shows a dash in the header", async () => {
    docTokens = null;
    renderTab();
    await openPreview();
    const dialog = await screen.findByRole("dialog", { name: "specs/a.md" });
    expect(await screen.findByText("body text")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("≈ — tokens");
    expect(dialog).not.toHaveTextContent("≈ 0 tokens");
  });

  it("Attach attaches, Attached detaches", async () => {
    renderTab();
    await openPreview();
    await screen.findByText("body text");
    fireEvent.click(screen.getByRole("button", { name: "Attach" }));
    await waitFor(() => expect(puts).toEqual([["specs/a.md"]]));
    const attached = await screen.findByRole("button", { name: "Attached" });
    fireEvent.click(attached);
    await waitFor(() => expect(puts).toEqual([["specs/a.md"], []]));
  });

  it("a document from a skill shows 'Attached through' and no button", async () => {
    inherited = [{ path: "docs/c.md", state: "ok", tokens: 100, skills: ["api-contract"] }];
    renderTab();
    const group = await screen.findByRole("list", { name: "From skills" });
    fireEvent.click(within(group).getByRole("button", { name: "Preview docs/c.md" }));
    expect(await screen.findByText("Attached through api-contract")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attach" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Attached" })).toBeNull();
  });

  it("Escape closes it and the focus goes back to the button that opened it", async () => {
    renderTab();
    const opener = await openPreview();
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(opener).toHaveFocus();
  });

  it("a click outside and the close button close it", async () => {
    renderTab();
    await openPreview();
    const dialog = await screen.findByRole("dialog");
    const backdrop = dialog.previousElementSibling as HTMLElement;
    fireEvent.click(backdrop);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await openPreview();
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("focus goes to the tab's heading when the opening button is gone", async () => {
    renderTab();
    await openPreview();
    await screen.findByRole("dialog");
    // Attaching reorders nothing here, but removing the opener from the DOM must not lose the focus.
    const opener = screen.getByRole("button", { name: "Preview specs/a.md", hidden: true });
    opener.remove();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Project context" })).toHaveFocus());
  });

  it("says so when the document is no longer in the repository", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NextIntlClientProvider locale="en" messages={{ context: messages }}>
          <DocumentPreview repoId="r1" path="specs/none.md" attached={false} onToggle={() => {}} onClose={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("This document is no longer in the repository.")).toBeInTheDocument();
  });
});
