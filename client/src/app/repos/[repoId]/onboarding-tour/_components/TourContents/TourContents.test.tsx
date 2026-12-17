/* TourContents, "ON THIS PAGE": the pressed name stays marked until the user scrolls, and the observed area starts
   below the scroll margin of the cards. A fake IntersectionObserver stands in for the browser. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboardingTour from "../../../../../../../messages/en/onboardingTour.json";
import { CARD_IDS } from "../TourCards";
import { TourContents } from "./TourContents";

type Cb = (entries: unknown[]) => void;
const observers: { cb: Cb; options: IntersectionObserverInit | undefined }[] = [];
class FakeObserver {
  constructor(cb: Cb, options?: IntersectionObserverInit) {
    observers.push({ cb, options });
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

function show(onSelect = vi.fn()) {
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  return render(
    <NextIntlClientProvider locale="en" messages={{ onboardingTour }}>
      {CARD_IDS.map((id) => (
        <section key={id} id={id} />
      ))}
      <TourContents onSelect={onSelect} enabled />
    </NextIntlClientProvider>,
  );
}
const report = (id: string, isIntersecting = true) =>
  act(() => {
    for (const o of observers) o.cb([{ target: document.getElementById(id), isIntersecting }]);
  });
const current = () => screen.getAllByRole("link").find((a) => a.getAttribute("aria-current") === "true")?.textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  observers.length = 0;
});

describe("the part that is being read", () => {
  it("the observed area starts below the top of the cards, not at the top of the screen", () => {
    show();
    const margin = observers[0]?.options?.rootMargin ?? "";
    const top = /^-(\d+)px /.exec(margin);
    expect(top).not.toBeNull();
    expect(Number(top![1])).toBeGreaterThanOrEqual(56);
  });

  it("after a press the pressed name stays marked while the smooth scroll reports other cards", () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "Critical paths" }));
    report("architecture-overview");
    report("critical-paths");
    report("architecture-overview", false);
    expect(current()).toBe("Critical paths");
  });

  it("a last card that cannot reach the top stays marked after its press", () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "First tasks" }));
    report("guided-reading-path");
    expect(current()).toBe("First tasks");
  });

  it("a scroll by the user ends the hold: the card at the top is marked again", () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "Critical paths" }));
    report("critical-paths");
    fireEvent.wheel(document.body);
    report("how-to-run-locally");
    report("critical-paths", false);
    expect(current()).toBe("How to run locally");
  });

  it("a scroll key ends the hold, Enter on a link does not", () => {
    show();
    fireEvent.click(screen.getByRole("link", { name: "Critical paths" }));
    fireEvent.keyDown(document.body, { key: "Enter" });
    report("architecture-overview");
    expect(current()).toBe("Critical paths");
    fireEvent.keyDown(document.body, { key: "PageDown" });
    report("how-to-run-locally");
    expect(current()).toBe("Architecture overview");
  });
});
