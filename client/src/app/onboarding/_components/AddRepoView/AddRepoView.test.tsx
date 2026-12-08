/**
 * AddRepoView — the add-repository form: submit a URL, land on that repo's PR
 * list; a failed import shows the reason and stays on the form.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/addRepo.json";

const push = vi.fn();
const mutateAsync = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/hooks", () => ({
  useAddRepo: () => ({ mutateAsync, isPending: false }),
}));

import { ApiError } from "@/lib/api";
import { AddRepoView } from "./AddRepoView";

beforeEach(() => {
  push.mockReset();
  mutateAsync.mockReset();
});
afterEach(cleanup);

function renderView() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ addRepo: messages }}>
      <AddRepoView />
    </NextIntlClientProvider>,
  );
}

describe("AddRepoView", () => {
  it("shows the form texts, with a link to the API keys settings", () => {
    renderView();
    expect(screen.getByRole("heading", { name: messages.title })).toBeInTheDocument();
    expect(screen.getByText(messages.urlLabel)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings → API Keys" })).toHaveAttribute("href", "/settings/api-keys");
    expect(screen.getByText("esc")).toBeInTheDocument();
    // Nothing to submit yet.
    expect(screen.getByRole("button", { name: messages.submit })).toBeDisabled();
  });

  it("adds the repository and opens its pull requests", async () => {
    mutateAsync.mockResolvedValue({ id: "repo-1" });
    renderView();

    fireEvent.change(screen.getByPlaceholderText(messages.urlPlaceholder), {
      target: { value: "  https://github.com/acme/payments-api  " },
    });
    fireEvent.click(screen.getByRole("button", { name: messages.submit }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/repos/repo-1/pulls"));
    expect(mutateAsync).toHaveBeenCalledWith("https://github.com/acme/payments-api");
  });

  it("shows the API's reason when the import fails, and a generic one otherwise", async () => {
    mutateAsync.mockRejectedValueOnce(new ApiError("Repository not found on GitHub", 404));
    renderView();
    const input = screen.getByPlaceholderText(messages.urlPlaceholder);
    fireEvent.change(input, { target: { value: "https://github.com/acme/nope" } });
    fireEvent.click(screen.getByRole("button", { name: messages.submit }));
    expect(await screen.findByText("Repository not found on GitHub")).toBeInTheDocument();

    mutateAsync.mockRejectedValueOnce(new Error("boom"));
    fireEvent.click(screen.getByRole("button", { name: messages.submit }));
    expect(await screen.findByText(messages.error)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("goes back to the app on Cancel", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: messages.cancel }));
    expect(push).toHaveBeenCalledWith("/");
  });
});
