/* AppShell — the sidebar: Project Context stands in WORKSPACE, leads to the repo's page and is marked there. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import shell from "../../../messages/en/shell.json";
import common from "../../../messages/en/common.json";

const nav = vi.hoisted(() => ({ pathname: "/repos/r1/context" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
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
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));

import { AppShell } from "./AppShell";

afterEach(() => {
  cleanup();
  nav.pathname = "/repos/r1/context";
});

function renderShell() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell, common }}>
      <AppShell>
        <p>page</p>
      </AppShell>
    </NextIntlClientProvider>,
  );
}

describe("AppShell sidebar", () => {
  it("has Project Context under Pull Requests, leading to the repository's page", () => {
    renderShell();
    const item = screen.getByRole("link", { name: /Project Context/ });
    expect(item).toHaveAttribute("href", "/repos/r1/context");
    const links = screen.getAllByRole("link").map((l) => l.textContent ?? "");
    const pulls = links.findIndex((x) => x.includes("Pull Requests"));
    const context = links.findIndex((x) => x.includes("Project Context"));
    expect(context).toBe(pulls + 2); // Onboarding Tour stands between them
  });

  it("has Onboarding Tour between Pull Requests and Project Context, leading to the tour (AC-1)", () => {
    renderShell();
    const item = screen.getByRole("link", { name: /Onboarding Tour/ });
    expect(item).toHaveAttribute("href", "/repos/r1/onboarding-tour");
    const links = screen.getAllByRole("link").map((l) => l.textContent ?? "");
    const pulls = links.findIndex((x) => x.includes("Pull Requests"));
    expect(links.findIndex((x) => x.includes("Onboarding Tour"))).toBe(pulls + 1);
    expect(links.findIndex((x) => x.includes("Project Context"))).toBe(pulls + 2);
  });

  it("marks the item on the page and not elsewhere", () => {
    const view = renderShell();
    const marked = (label: string) => {
      const link = within(view.container).getByRole("link", { name: new RegExp(label) });
      return link.firstElementChild?.getAttribute("style")?.includes("var(--bg-hover)") ?? false;
    };
    expect(marked("Project Context")).toBe(true);
    expect(marked("Pull Requests")).toBe(false);
  });

  it("marks Onboarding Tour as current on its page, and no other item (AC-1)", () => {
    nav.pathname = "/repos/r1/onboarding-tour";
    const view = renderShell();
    const marked = (label: string) => {
      const link = within(view.container).getByRole("link", { name: new RegExp(label) });
      return link.firstElementChild?.getAttribute("style")?.includes("var(--bg-hover)") ?? false;
    };
    expect(marked("Onboarding Tour")).toBe(true);
    expect(marked("Pull Requests")).toBe(false);
    expect(marked("Project Context")).toBe(false);
  });

  it("does not mark Onboarding Tour while the setup wizard at /onboarding is open (AC-2)", () => {
    nav.pathname = "/onboarding";
    const view = renderShell();
    const marked = (label: string) => {
      const link = within(view.container).getByRole("link", { name: new RegExp(label) });
      return link.firstElementChild?.getAttribute("style")?.includes("var(--bg-hover)") ?? false;
    };
    expect(marked("Onboarding Tour")).toBe(false);
    expect(marked("Pull Requests")).toBe(false);
    expect(marked("Project Context")).toBe(false);
  });
});
