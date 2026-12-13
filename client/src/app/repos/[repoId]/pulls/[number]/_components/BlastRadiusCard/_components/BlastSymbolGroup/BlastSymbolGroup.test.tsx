import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { DownstreamImpact } from "@devdigest/shared";
import blast from "../../../../../../../../../../messages/en/blast.json";
import { BlastSymbolGroup } from "./BlastSymbolGroup";

afterEach(cleanup);

const GROUP: DownstreamImpact = {
  symbol: "rateLimit",
  callers: [
    { name: "publicIndex", file: "src/api/public/index.ts", line: 23 },
    { name: "reset", file: "src/jobs/reset.ts", line: 7 },
  ],
  endpoints_affected: ["GET /api/public/items"],
  crons_affected: ["reset-rate-buckets"],
};

const hrefFor = (file: string, line: number) => `https://github.com/acme/api/blob/abc/${file}#L${line}`;

function renderGroup(expanded: boolean, href: typeof hrefFor | (() => null) = hrefFor, onToggle = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ blast }}>
      <BlastSymbolGroup group={GROUP} expanded={expanded} onToggle={onToggle} hrefFor={href} />
    </NextIntlClientProvider>,
  );
  return onToggle;
}

describe("BlastSymbolGroup", () => {
  it("collapsed: shows only the symbol row with its caller count", () => {
    renderGroup(false);
    const toggle = screen.getByRole("button", { name: "Show callers of rateLimit" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("rateLimit()")).toBeInTheDocument();
    expect(screen.getByText("2 callers")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("asks to toggle when the row is clicked", () => {
    const onToggle = renderGroup(false);
    fireEvent.click(screen.getByRole("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it("expanded: callers are links to the exact line, opened in a new tab", () => {
    renderGroup(true);
    expect(screen.getByRole("button", { name: "Hide callers of rateLimit" })).toHaveAttribute("aria-expanded", "true");
    const link = screen.getByRole("link", { name: "src/api/public/index.ts:23" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/blob/abc/src/api/public/index.ts#L23");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("puts endpoints and crons in separate rows", () => {
    renderGroup(true);
    const endpoints = screen.getByLabelText("Affected endpoints");
    const crons = screen.getByLabelText("Affected cron jobs");
    expect(endpoints).toHaveTextContent("GET /api/public/items");
    expect(endpoints).not.toHaveTextContent("reset-rate-buckets");
    expect(crons).toHaveTextContent("reset-rate-buckets");
  });

  it("renders a caller as plain text when no link can be built", () => {
    renderGroup(true, () => null);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("src/api/public/index.ts:23")).toBeInTheDocument();
  });
});
