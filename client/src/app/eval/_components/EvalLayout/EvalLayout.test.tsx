/* EvalLayout — /eval and /eval/<id> render inside the app shell: sidebar with "Eval Dashboard" marked, one breadcrumb. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import shell from "../../../../../messages/en/shell.json";
import common from "../../../../../messages/en/common.json";
import evalMessages from "../../../../../messages/en/eval.json";

const nav = vi.hoisted(() => ({ pathname: "/eval", params: {} as Record<string, string> }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useParams: () => nav.params,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...rest}>{children}</a>,
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ repoId: "r1", repos: [], activeRepo: null, setRepoId: vi.fn(), reposLoaded: true }),
}));
vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: "dark", toggle: vi.fn() }) }));
vi.mock("@/lib/hooks", () => ({
  usePulls: () => ({ data: [] }),
  useDeleteRepo: () => ({ mutate: vi.fn() }),
  useRefreshRepo: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [{ id: "a1", name: "Security Reviewer" }], isLoading: false }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));

import { EvalLayout } from "./EvalLayout";

afterEach(() => {
  cleanup();
  nav.pathname = "/eval";
  nav.params = {};
});

function renderLayout() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell, common, eval: evalMessages }}>
      <EvalLayout>
        <p>page</p>
      </EvalLayout>
    </NextIntlClientProvider>,
  );
}

const marked = (container: HTMLElement, label: string) =>
  within(container)
    .getAllByRole("link", { name: new RegExp(label) })
    .some((l) => l.getAttribute("aria-current") === "page");

describe("EvalLayout", () => {
  it("wraps /eval in the shell with Eval Dashboard marked", () => {
    const view = renderLayout();
    expect(screen.getByText("page")).toBeInTheDocument();
    expect(marked(view.container, "Eval Dashboard")).toBe(true);
    expect(marked(view.container, "Pull Requests")).toBe(false);
    expect(screen.getByText("Skills Lab")).toBeInTheDocument();
  });

  it("keeps the shell and adds the agent name to the breadcrumb on /eval/<id>", () => {
    nav.pathname = "/eval/a1";
    nav.params = { agentId: "a1" };
    const view = renderLayout();
    expect(marked(view.container, "Eval Dashboard")).toBe(true);
    expect(screen.getByText("Security Reviewer")).toBeInTheDocument();
    expect(screen.getByText("page")).toBeInTheDocument();
  });
});
