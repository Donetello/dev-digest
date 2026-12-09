import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../messages/en/common.json";
import RootError from "./error";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("root error boundary screen", () => {
  it("explains the failure and lets the user retry", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ common: messages }}>
        <RootError error={new Error("boom")} reset={reset} />
      </NextIntlClientProvider>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(messages.states.error);
    expect(screen.getByRole("alert")).toHaveTextContent(messages.routeError.body);

    fireEvent.click(screen.getByRole("button"));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
