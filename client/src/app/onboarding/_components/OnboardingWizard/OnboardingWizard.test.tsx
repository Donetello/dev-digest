/**
 * OnboardingWizard — first-run wizard: OpenAI key → GitHub PAT → Add repo.
 * A configured key shows "Connected" and its step can be skipped with Continue.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/onboarding.json";
import addRepo from "../../../../../messages/en/addRepo.json";

const mutateAsync = vi.fn();
let status: Record<string, boolean> | undefined = { openai: true, github: false };

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/hooks", () => ({
  useSecretsStatus: () => ({ data: status }),
  useTestConnection: () => ({ mutateAsync, isPending: false }),
  useAddRepo: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { OnboardingWizard } from "./OnboardingWizard";

afterEach(() => {
  cleanup();
  mutateAsync.mockReset();
  status = { openai: true, github: false };
});

function renderWizard() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ onboarding: messages, addRepo }}>
      <OnboardingWizard />
    </NextIntlClientProvider>,
  );
}

describe("OnboardingWizard", () => {
  it("shows step 1 with Connected for a configured key, and Continue skips it", () => {
    renderWizard();
    expect(screen.getByRole("heading", { name: messages.wizard.openai.title })).toBeInTheDocument();
    expect(screen.getByText(messages.wizard.connected)).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 3 · You can change keys later in Settings")).toBeInTheDocument();
    // Never pre-filled.
    expect(screen.getByPlaceholderText(messages.wizard.placeholderConnected)).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: messages.wizard.continue }));
    expect(screen.getByRole("heading", { name: messages.wizard.github.title })).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 3 · You can change keys later in Settings")).toBeInTheDocument();
  });

  it("blocks Continue on an unconfigured step until a key is typed, then verifies it before advancing", async () => {
    renderWizard();
    fireEvent.click(screen.getByRole("button", { name: messages.wizard.continue }));
    const cont = screen.getByRole("button", { name: messages.wizard.continue });
    expect(cont).toBeDisabled();

    mutateAsync.mockResolvedValueOnce({ provider: "github", ok: false, message: "Bad credentials" });
    const input = screen.getByPlaceholderText(messages.wizard.placeholder);
    fireEvent.change(input, { target: { value: "ghp_x" } });
    fireEvent.click(cont);
    await screen.findByText("Bad credentials");
    expect(mutateAsync).toHaveBeenCalledWith({ provider: "github", key: "ghp_x" });
    expect(screen.queryByRole("heading", { name: addRepo.title })).not.toBeInTheDocument();

    mutateAsync.mockResolvedValueOnce({ provider: "github", ok: true, message: "OK" });
    fireEvent.click(screen.getByRole("button", { name: messages.wizard.continue }));
    await waitFor(() => expect(screen.getByRole("heading", { name: addRepo.title })).toBeInTheDocument());
    expect(screen.getByText("Step 3 of 3 · You can change keys later in Settings")).toBeInTheDocument();
  });

  it("goes back from the repo step", () => {
    status = { openai: true, github: true };
    renderWizard();
    fireEvent.click(screen.getByRole("button", { name: messages.wizard.continue }));
    fireEvent.click(screen.getByRole("button", { name: messages.wizard.continue }));
    fireEvent.click(screen.getByRole("button", { name: addRepo.back }));
    expect(screen.getByRole("heading", { name: messages.wizard.github.title })).toBeInTheDocument();
  });
});
