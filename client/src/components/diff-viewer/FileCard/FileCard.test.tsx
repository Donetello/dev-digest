/** FileCard — files with findings get a dot, open by default and mark the finding lines. */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@/lib/types";
import shellMessages from "../../../../messages/en/shell.json";
import { FileCard } from "./FileCard";
import type { DiffFinding } from "../helpers";

afterEach(cleanup);

/** 300 changed lines: above the auto-expand size limit. */
const BIG: PrFile = {
  path: "src/big.ts",
  additions: 300,
  deletions: 0,
  patch: "@@ -0,0 +1,2 @@\n+const key = 'sk_live';\n+export default key;",
};

const FINDING: DiffFinding = {
  path: "src/big.ts",
  startLine: 1,
  endLine: 1,
  rank: 0,
  color: "var(--crit)",
  icon: "AlertOctagon",
  label: "blocker",
  title: "Hardcoded secret",
};

const renderCard = (findings?: DiffFinding[]) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ shell: shellMessages }}>
      <FileCard file={BIG} findings={findings} />
    </NextIntlClientProvider>,
  );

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
