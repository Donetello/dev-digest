/* TourCards, size of targets (NFR-6): the file links of the rows and the scope links of the tasks are at least
   24 px high. jsdom has no layout, so the box is read from the style. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboardingTour from "../../../../../../../messages/en/onboardingTour.json";
import { exampleTour } from "../../test-fixtures";

vi.mock("@/lib/theme", () => ({ useTheme: () => ({ theme: "dark", toggle: vi.fn(), set: vi.fn() }) }));
vi.mock("mermaid", () => ({
  default: { initialize: vi.fn(), parse: vi.fn(async () => true), render: vi.fn(async () => ({ svg: "<svg></svg>" })) },
}));

import { TourCards, ALL_OPEN } from ".";

afterEach(cleanup);

describe("file links in rows and tasks", () => {
  it("have a box of at least 24 px and still wrap", () => {
    const tour = exampleTour();
    render(
      <NextIntlClientProvider locale="en" messages={{ onboardingTour }}>
        <TourCards tour={tour} repoFullName="acme/payments-api" open={ALL_OPEN} onToggle={() => undefined} />
      </NextIntlClientProvider>,
    );
    const rows = [
      screen.getByRole("region", { name: "Critical paths" }),
      screen.getByRole("region", { name: "Guided reading path" }),
      screen.getByRole("region", { name: "First tasks" }),
    ];
    for (const card of rows) {
      const links = Array.from(card.querySelectorAll<HTMLAnchorElement>("a.mono"));
      expect(links.length).toBeGreaterThan(0);
      for (const a of links) {
        expect(parseFloat(a.style.minHeight)).toBeGreaterThanOrEqual(24);
        expect(a.style.overflowWrap).toBe("anywhere");
      }
    }
  });
});
