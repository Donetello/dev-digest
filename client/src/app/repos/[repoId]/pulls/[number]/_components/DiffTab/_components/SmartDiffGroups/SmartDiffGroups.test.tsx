/** SmartDiffGroups — role order and labels, default collapse, `● N` only for N > 0 after a review. */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@devdigest/shared";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import { SmartDiffGroups, type SmartDiffFileGroup } from "./SmartDiffGroups";

afterEach(cleanup);

const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null });

const GROUPS: SmartDiffFileGroup[] = [
  { role: "core", files: [file("src/app.ts"), file("src/b.ts")], filesWithFindings: 1 },
  { role: "tests", files: [file("src/app.test.ts")], filesWithFindings: 0 },
  { role: "wiring", files: [file("vitest.config.ts")], filesWithFindings: 0 },
  { role: "docs", files: [file("README.md")], filesWithFindings: 0 },
  { role: "boilerplate", files: [file("pnpm-lock.yaml")], filesWithFindings: 0 },
];

const renderGroups = (showCounts: boolean) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ prReview }}>
      <SmartDiffGroups
        groups={GROUPS}
        showCounts={showCounts}
        renderFiles={(files) => (
          <ul>
            {files.map((f) => (
              <li key={f.path}>{f.path}</li>
            ))}
          </ul>
        )}
      />
    </NextIntlClientProvider>,
  );

describe("SmartDiffGroups", () => {
  it("shows the five groups in order, expands core and collapses docs/boilerplate by default", () => {
    renderGroups(true);
    const headers = screen.getAllByRole("button").map((b) => b.textContent ?? "");
    expect(headers.map((h) => h.match(/Core|Tests|Wiring|Docs|Boilerplate/)?.[0])).toEqual([
      "Core",
      "Tests",
      "Wiring",
      "Docs",
      "Boilerplate",
    ]);
    expect(headers[0]).toContain("2 files");
    expect(headers[1]).toContain("1 file");

    expect(screen.getByText("src/app.ts")).toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();
    expect(screen.queryByText("pnpm-lock.yaml")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Boilerplate/ }));
    expect(screen.getByText("pnpm-lock.yaml")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Core/ }));
    expect(screen.queryByText("src/app.ts")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Core/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("after a review marks only the groups that have findings", () => {
    renderGroups(true);
    expect(screen.getAllByLabelText(/with findings/)).toHaveLength(1);
    expect(screen.getByLabelText("1 file with findings")).toHaveTextContent("●1");
  });

  it("before a review there is no marker at all", () => {
    renderGroups(false);
    expect(screen.queryByLabelText(/with findings/)).not.toBeInTheDocument();
  });
});
