import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/agents.json";

const m = vi.hoisted(() => ({ push: vi.fn(), mutateAsync: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("@/lib/hooks/agents", () => ({
  useCreateAgent: () => ({ mutateAsync: m.mutateAsync, isPending: false }),
}));

import { CreateAgentModal } from "./CreateAgentModal";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CreateAgentModal", () => {
  it("a template pre-fills only the name; creating opens the new agent", async () => {
    m.mutateAsync.mockResolvedValue({ id: "new1" });
    const onClose = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
        <CreateAgentModal initialName="Mentor" onClose={onClose} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByDisplayValue("Mentor")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create agent" }));
    await vi.waitFor(() => expect(m.push).toHaveBeenCalledWith("/agents/new1?tab=config"));
    expect(m.mutateAsync.mock.calls[0]![0]).toMatchObject({ name: "Mentor", description: "" });
    expect(onClose).toHaveBeenCalled();
  });
});
