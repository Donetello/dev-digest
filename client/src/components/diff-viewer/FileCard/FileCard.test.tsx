/** FileCard — files with findings get a dot, open by default and mark the finding lines. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@/lib/types";
import shellMessages from "../../../../messages/en/shell.json";
import { FileCard } from "./FileCard";
import type { DiffFinding } from "../helpers";
import type { DiffFindingApi } from "../findings";

afterEach(cleanup);

/** 300 changed lines: above the auto-expand size limit. */
const BIG: PrFile = {
  path: "src/big.ts",
  additions: 300,
  deletions: 0,
  patch: "@@ -0,0 +1,2 @@\n+const key = 'sk_live';\n+export default key;",
};

const FINDING: DiffFinding = {
  id: "f1",
  path: "src/big.ts",
  startLine: 1,
  endLine: 1,
  rank: 0,
  color: "var(--crit)",
  icon: "AlertOctagon",
  label: "blocker",
  title: "Hardcoded secret",
};

const renderCard = (findings?: DiffFinding[], findingCards?: DiffFindingApi) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
      <FileCard file={BIG} findings={findings} findingCards={findingCards} />
    </NextIntlClientProvider>,
  );

const cards = (showCards: boolean): DiffFindingApi => ({
  showCards,
  renderCard: (id) => <div>card {id}</div>,
});

describe("FileCard — findings", () => {
  it("a large file without findings starts collapsed", () => {
    renderCard();
    expect(screen.queryByText("const key = 'sk_live';")).not.toBeInTheDocument();
    expect(screen.queryByTestId("file-finding-dot")).not.toBeInTheDocument();
  });

  it("a file with findings starts open, shows a dot and labels the finding line", () => {
    renderCard([FINDING]);
    expect(screen.getByTestId("file-finding-dot")).toBeInTheDocument();
    expect(screen.getByText("const key = 'sk_live';")).toBeInTheDocument();
    expect(screen.getAllByText("blocker")).toHaveLength(1);
    expect(screen.getAllByTitle("Hardcoded secret")).toHaveLength(2); // file dot + line bar
  });
});

describe("FileCard — finding cards", () => {
  it("puts the card right under its start line and the stray one in the 'outside the diff' block", () => {
    renderCard([FINDING, { ...FINDING, id: "f2", startLine: 99, title: "Far away" }], cards(true));
    const line = screen.getByText("const key = 'sk_live';");
    const card = screen.getByText("card f1");
    // the card follows the line's row, ahead of the next line
    expect(line.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getByText("export default key;")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("1 finding outside the diff")).toBeInTheDocument();
    const off = screen.getByText("card f2");
    expect(screen.getByText("1 finding outside the diff").parentElement).toContainElement(off);
    expect(screen.getAllByText(/^card /)).toHaveLength(2);
  });

  it("showCards: false hides the cards and the block, but the dot and the label stay", () => {
    renderCard([FINDING, { ...FINDING, id: "f2", startLine: 99 }], cards(false));
    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expect(screen.queryByText(/outside the diff/)).not.toBeInTheDocument();
    expect(screen.getByTestId("file-finding-dot")).toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
  });

  it("without the slot nothing extra is rendered", () => {
    renderCard([FINDING]);
    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expect(screen.queryByText(/outside the diff/)).not.toBeInTheDocument();
  });
});

describe("FileCard - target (the PR brief)", () => {
  const renderTarget = (target: { path: string; line: number | null } | null, file: PrFile = BIG) =>
    render(
      <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
        <FileCard file={file} target={target} />
      </NextIntlClientProvider>,
    );

  it("opens a large collapsed file, gives it the blue border and the focus, and scrolls to it (AC-43)", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { container } = renderTarget({ path: "src/big.ts", line: null });
    expect(screen.getByText("const key = 'sk_live';")).toBeInTheDocument();
    const card = container.querySelector("[data-target-file]") as HTMLElement;
    expect(card).toHaveStyle({ border: "1px solid var(--accent)" });
    expect(card).toHaveFocus();
    expect(scroll).toHaveBeenCalled();
  });

  it("marks the row of the line, and only the file when the line is not in the diff (EC-9)", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const first = renderTarget({ path: "src/big.ts", line: 2 });
    const marked = first.container.querySelectorAll("[data-brief-target-line]");
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent("export default key;");
    cleanup();
    const second = renderTarget({ path: "src/big.ts", line: 99 });
    expect(second.container.querySelectorAll("[data-brief-target-line]")).toHaveLength(0);
    expect(second.container.querySelector("[data-target-file]")).not.toBeNull();
  });

  it("a card that is not the target stays as it is", () => {
    const { container } = renderTarget({ path: "other.ts", line: 1 });
    expect(container.querySelector("[data-target-file]")).toBeNull();
    expect(screen.queryByText("const key = 'sk_live';")).not.toBeInTheDocument();
  });

  it("a binary file shows the 'no diff text' message (EC-8)", () => {
    Element.prototype.scrollIntoView = vi.fn();
    renderTarget({ path: "img.png", line: 3 }, { path: "img.png", additions: 0, deletions: 0, patch: null } as PrFile);
    expect(screen.getByText(shellMessages.diffViewer.noDiffText)).toBeInTheDocument();
  });
});
