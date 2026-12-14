/* TourCards — the five cards (AC-4, AC-6, AC-7, AC-39, AC-50, NFR-6): every line of ui.md section 2 for a full tour
   and a skeleton, links to GitHub at the commit, the copy buttons, the open and closed state. mermaid is mocked
   (jsdom cannot draw), our component is not. */
import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingTour } from "@devdigest/shared";
import onboardingTour from "../../../../../../../messages/en/onboardingTour.json";
import { exampleTour, skeletonTour } from "../../test-fixtures";

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  parse: vi.fn(async () => true),
  render: vi.fn(async () => ({ svg: '<svg data-testid="drawing"></svg>' })),
}));
vi.mock("mermaid", () => ({ default: mermaid }));
const theme = vi.hoisted(() => ({ value: "dark" as "dark" | "light" }));
vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: theme.value, toggle: vi.fn(), set: vi.fn() }) }));

import { TourCards, ALL_OPEN, type CardId } from ".";

const COMMIT = "807353b1c0ffee807353b1c0ffee807353b1c0ff";
const BLOB = `https://github.com/acme/payments-api/blob/${COMMIT}`;

function Harness({ tour, initial = ALL_OPEN }: { tour: OnboardingTour; initial?: Record<CardId, boolean> }) {
  const [open, setOpen] = React.useState(initial);
  return (
    <TourCards tour={tour} repoFullName="acme/payments-api" open={open} onToggle={(id) => setOpen((o) => ({ ...o, [id]: !o[id] }))} />
  );
}

function show(tour: OnboardingTour, initial?: Record<CardId, boolean>) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ onboardingTour }}>
      <Harness tour={tour} initial={initial} />
    </NextIntlClientProvider>,
  );
}

const card = (name: string) => screen.getByRole("region", { name });

beforeEach(() => {
  theme.value = "dark";
  mermaid.initialize.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a full tour (AC-4)", () => {
  it("shows the five cards in order, all open", () => {
    show(exampleTour());
    const headers = screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent);
    expect(headers).toEqual(["Architecture overview", "Critical paths", "How to run locally", "Guided reading path", "First tasks"]);
    expect(screen.getAllByRole("region").map((r) => r.id)).toEqual([
      "architecture-overview",
      "critical-paths",
      "how-to-run-locally",
      "guided-reading-path",
      "first-tasks",
    ]);
  });

  it("Architecture overview: text, stack and the diagram with its text form", async () => {
    show(exampleTour());
    const arch = within(card("Architecture overview"));
    expect(arch.getByText("payments-api").tagName).toBe("STRONG");
    expect(arch.getByText(/Stack:/)).toHaveTextContent("Stack: JavaScript/TypeScript, pnpm, Fastify, redis");
    // The drawing is hidden from a screen reader; its text is not.
    await waitFor(() => expect(arch.getByTestId("drawing")).toBeInTheDocument());
    expect(arch.getByTestId("drawing").closest("[aria-hidden='true']")).not.toBeNull();
    const list = arch.getByRole("list", { name: "Diagram of the architecture" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["src/api imports src/lib", "redis"]);
  });

  it("the diagram is drawn with the theme of the page", async () => {
    theme.value = "light";
    show(exampleTour());
    await waitFor(() => expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: "default" })));
  });

  it("the text form is there when the drawing fails", async () => {
    mermaid.parse.mockResolvedValueOnce(false as never);
    show(exampleTour());
    const arch = within(card("Architecture overview"));
    await waitFor(() => expect(mermaid.parse).toHaveBeenCalled());
    expect(arch.queryByTestId("drawing")).toBeNull();
    expect(arch.getByRole("list", { name: "Diagram of the architecture" })).toBeInTheDocument();
  });

  it("a service with an arrow reads 'depends on'", () => {
    const base = exampleTour();
    show({ ...base, architecture: { ...base.architecture, edges: [{ from: "a", to: "c" }] } });
    const items = within(card("Architecture overview")).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["src/api depends on redis", "src/lib"]);
  });

  it("Critical paths: file icon, full path as a link, the reason and a button Open", () => {
    show(exampleTour());
    const rows = within(card("Critical paths")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const first = within(rows[0]!);
    expect(first.getByRole("link", { name: "src/server.ts" })).toHaveAttribute("href", `${BLOB}/src/server.ts`);
    expect(rows[0]).toHaveTextContent("— Starts the application");
    expect(first.getByRole("link", { name: "Open src/server.ts" })).toHaveAttribute("href", `${BLOB}/src/server.ts`);
  });

  it("How to run locally: numbered commands with the comment, the warning", () => {
    show(exampleTour());
    const run = within(card("How to run locally"));
    const rows = run.getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(rows[1]).toHaveTextContent("cp .env.example .env # set API_KEY");
    expect(run.getByText("These commands run code of this repository. Read them before you run them.")).toBeInTheDocument();
  });

  it("Guided reading path: numbered rows, a link and the explanation under it", () => {
    show(exampleTour());
    const rows = within(card("Guided reading path")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      "1src/server.tsSee the whole request in one file",
      "2src/lib/redis.tsImported by 23 files",
    ]);
    expect(within(rows[1]!).getByRole("link")).toHaveAttribute("href", `${BLOB}/src/lib/redis.ts`);
  });

  it("First tasks: title, scope as a link (path:line to the line) and the complexity", () => {
    show(exampleTour());
    const tasks = within(card("First tasks"));
    expect(tasks.getByRole("heading", { name: "Add tests for the rate limiter" })).toBeInTheDocument();
    expect(tasks.getByRole("link", { name: "src/api/auth.ts:42" })).toHaveAttribute("href", `${BLOB}/src/api/auth.ts#L42`);
    expect(tasks.getByRole("link", { name: "src/lib/limit.ts" })).toHaveAttribute("href", `${BLOB}/src/lib/limit.ts`);
    expect(tasks.getByText("Medium complexity")).toBeInTheDocument();
    expect(tasks.getByText("Low complexity")).toBeInTheDocument();
  });

  it("a task about a missing README or example environment file has no link (A-16)", () => {
    show(
      exampleTour({
        readme_path: null,
        run_steps: [],
        first_tasks: [
          { title: "Write a README", path: "README.md", line: null, complexity: "low" },
          { title: "Describe the environment variables", path: ".env.example", line: null, complexity: "low" },
        ],
      }),
    );
    const tasks = within(card("First tasks"));
    expect(tasks.queryAllByRole("link")).toHaveLength(0);
    expect(tasks.getByText("README.md")).toBeInTheDocument();
  });
});

describe("links open the file at the commit of the tour (AC-6)", () => {
  it("in a new tab, without opener", () => {
    show(exampleTour());
    for (const link of within(card("Critical paths")).getAllByRole("link")) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
});

describe("the overview makes links only of files of the tour (AC-39)", () => {
  it("one link: the file; a folder, a missing file and a Markdown link stay text", () => {
    const base = exampleTour();
    show({
      ...base,
      architecture: {
        ...base.architecture,
        overview: "Code is in `src/server.ts`, `src/api` and `src/ghost.ts`. [x](https://evil.example) <b>no</b>",
        linked_paths: ["src/server.ts"],
      },
    });
    const arch = within(card("Architecture overview"));
    const links = arch.getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["src/server.ts"]);
    expect(links[0]).toHaveAttribute("href", `${BLOB}/src/server.ts`);
    expect(arch.getByText("src/api").tagName).toBe("CODE");
    expect(arch.getByText("src/ghost.ts").tagName).toBe("CODE");
    expect(arch.getByText(/\[x\]\(https:\/\/evil\.example\) <b>no<\/b>/)).toBeInTheDocument();
    expect(card("Architecture overview").querySelector("b, img, a[href*='evil']")).toBeNull();
  });
});

describe("copy of a command (AC-7, AC-50)", () => {
  it("puts only the command on the clipboard, shows a check mark and says Copied", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show(exampleTour());
    fireEvent.click(screen.getByRole("button", { name: "Copy cp .env.example .env" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("cp .env.example .env"));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(screen.queryByText("Could not copy.")).toBeNull();
  });

  it("a clipboard that rejects says Could not copy., never Copied", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    show(exampleTour());
    fireEvent.click(screen.getByRole("button", { name: "Copy pnpm dev" }));
    expect(await screen.findByText("Could not copy.")).toBeInTheDocument();
    expect(screen.queryByText("Copied")).toBeNull();
  });

  it("a missing clipboard says Could not copy.", async () => {
    vi.stubGlobal("navigator", {});
    show(exampleTour());
    fireEvent.click(screen.getByRole("button", { name: "Copy pnpm install" }));
    expect(await screen.findByText("Could not copy.")).toBeInTheDocument();
  });

  it("the message goes after 2 seconds", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    show(exampleTour());
    fireEvent.click(screen.getByRole("button", { name: "Copy pnpm dev" }));
    await screen.findByText("Copied");
    await waitFor(() => expect(screen.queryByText("Copied")).toBeNull(), { timeout: 3000 });
  });
});

describe("the open and closed state", () => {
  it("a press on the header closes and opens the card and tells a screen reader", () => {
    show(exampleTour());
    const header = screen.getByRole("button", { name: "Critical paths" });
    expect(header).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("critical-paths-body")).toHaveAttribute("hidden");
    fireEvent.click(header);
    expect(header).toHaveAttribute("aria-expanded", "true");
  });
});

describe("empty cards and a skeleton", () => {
  const EMPTY: Partial<OnboardingTour> = {
    critical_paths: [],
    reading_path: [],
    run_steps: [],
    first_tasks: [],
    readme_path: "README.md",
  };

  it("every card without rows has its text; no commands links to the README", () => {
    const base = exampleTour();
    show({ ...base, ...EMPTY, architecture: { overview: null, stack: [], nodes: [], edges: [], linked_paths: [] } });
    expect(screen.getByText("No entry points were recognised.")).toBeInTheDocument();
    expect(screen.getByText("No run commands found in the root of the repository.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open README.md" })).toHaveAttribute("href", `${BLOB}/README.md`);
    expect(screen.getByText("No files to suggest.")).toBeInTheDocument();
    expect(screen.getByText("No obvious first task was found.")).toBeInTheDocument();
    expect(screen.queryByText(/Stack:/)).toBeNull();
    expect(screen.queryByRole("list", { name: "Diagram of the architecture" })).toBeNull();
    expect(screen.queryByText(/These commands run code/)).toBeNull();
  });

  it("no link to a README that is not there", () => {
    show(exampleTour({ ...EMPTY, readme_path: null }));
    expect(screen.queryByRole("link", { name: /Open README/ })).toBeNull();
  });

  it("fewer than two boxes: no diagram", () => {
    const base = exampleTour();
    show({ ...base, architecture: { ...base.architecture, nodes: [{ id: "a", label: "src", kind: "area" }], edges: [] } });
    expect(screen.queryByRole("list", { name: "Diagram of the architecture" })).toBeNull();
  });

  it("a skeleton: no overview text, no complexity badge, the facts stay", () => {
    show(skeletonTour("no_index"));
    const arch = within(card("Architecture overview"));
    expect(arch.queryByText("payments-api")).toBeNull();
    expect(arch.getByText(/Stack:/)).toBeInTheDocument();
    const tasks = within(card("First tasks"));
    expect(tasks.queryByText(/complexity/)).toBeNull();
    expect(tasks.getByRole("link", { name: "src/api/auth.ts:42" })).toBeInTheDocument();
    expect(within(card("Critical paths")).getAllByRole("listitem")).toHaveLength(2);
  });
});
