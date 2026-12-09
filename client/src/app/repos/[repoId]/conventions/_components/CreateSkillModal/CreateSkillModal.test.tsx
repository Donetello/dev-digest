import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";
import { ToastProvider } from "@/lib/toast";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { CreateSkillModal } from "./CreateSkillModal";

const ACCEPTED: ConventionCandidate[] = [
  {
    id: "c1",
    rule: "Use Result types",
    evidence_path: "src/a.ts",
    evidence_snippet: "x",
    confidence: 0.9,
    accepted: true,
    rejected: false,
    category: "errors",
    evidence_start_line: 3,
    evidence_end_line: 5,
  },
];

function stub(existing: string[], posts: { body?: Record<string, unknown> } = {}, status = 201) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url).pathname;
      const json = (b: unknown, s = 200) =>
        new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
      if (init?.method === "POST" && path === "/skills") {
        posts.body = JSON.parse(String(init.body));
        return status === 201 ? json({ id: "s9" }, 201) : json({ error: { message: "exists" } }, status);
      }
      if (path === "/skills") return json(existing.map((name, i) => ({ id: `s${i}`, name })));
      return json({ error: { message: "no route" } }, 404);
    }),
  );
}

function renderModal(onClose = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
        <ToastProvider>
          <CreateSkillModal repoFullName="acme/payments-api" accepted={ACCEPTED} onClose={onClose} />
        </ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return onClose;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CreateSkillModal", () => {
  it("shows the draft, the type, the Enabled switch (on) and the subtitle", () => {
    stub([]);
    renderModal();
    expect(screen.getByText(/Merged from 1 accepted convention in acme\/payments-api/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("repo-conventions");
    expect((screen.getByRole("textbox", { name: "Skill body (Markdown)" }) as HTMLTextAreaElement).value).toContain("Use Result types");
    expect(screen.getByRole("textbox", { name: "Type" })).toHaveValue("convention");
    expect(screen.getByRole("switch", { name: "Enabled" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Saving it on marks the reviewed body as vetted/)).toBeInTheDocument();
  });

  it("a taken name blocks Create and offers the free name", async () => {
    stub(["repo-conventions"]);
    renderModal();
    const use = await screen.findByRole("button", { name: "Use repo-conventions-2" });
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();
    fireEvent.click(use);
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("repo-conventions-2");
    expect(screen.getByRole("button", { name: "Create skill" })).toBeEnabled();
  });

  it("posts an enabled extracted convention skill with the edited body, then navigates", async () => {
    const posts: { body?: Record<string, unknown> } = {};
    stub([], posts);
    renderModal();
    fireEvent.change(screen.getByRole("textbox", { name: "Skill body (Markdown)" }), { target: { value: "# Edited\n" } });
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/s9"));
    expect(posts.body).toMatchObject({
      type: "convention",
      source: "extracted",
      enabled: true,
      body: "# Edited\n",
      name: "repo-conventions",
    });
  });

  it("switching Enabled off posts enabled false and explains the vetting step", async () => {
    const posts: { body?: Record<string, unknown> } = {};
    stub([], posts);
    renderModal();
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    expect(screen.getByText(/needs vetting/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/skills/s9"));
    expect(posts.body).toMatchObject({ enabled: false, source: "extracted" });
  });

  it("a 409 marks the name as taken", async () => {
    stub([], {}, 409);
    renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(await screen.findByText(/repo-conventions already exists/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
