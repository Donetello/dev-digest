import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/agents.json";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: new URLSearchParams(),
  agents: undefined as unknown[] | undefined,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: m.replace }),
  useSearchParams: () => m.search,
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: m.agents, isError: false, refetch: vi.fn() }),
  useCreateAgent: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { AgentsIndexView } from "./AgentsIndexView";

beforeEach(() => {
  m.replace.mockReset();
  m.search = new URLSearchParams();
});
afterEach(cleanup);

const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <AgentsIndexView />
    </NextIntlClientProvider>,
  );

describe("AgentsIndexView", () => {
  it("opens the first agent, keeping the tab", () => {
    m.agents = [{ id: "ag1" }, { id: "ag2" }];
    m.search = new URLSearchParams("tab=skills");
    renderView();
    expect(m.replace).toHaveBeenCalledWith("/agents/ag1?tab=skills");
  });

  it("with no agents shows the empty state; the CTA opens a blank create form", () => {
    m.agents = [];
    renderView();
    expect(m.replace).not.toHaveBeenCalled();
    expect(screen.getByText("No agents yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create your first agent" }));
    expect(screen.getByText("Create agent", { selector: "div" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Security Reviewer")).toHaveValue("");
  });

  it("Start from template lists the design's templates and pre-fills the name", () => {
    m.agents = [];
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Start from template" }));
    const names = ["Security Reviewer", "Performance Reviewer", "Conformance Checker", "Mentor", "Architecture Reviewer"];
    for (const n of names) expect(screen.getByRole("button", { name: n })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Conformance Checker" }));
    expect(screen.getByDisplayValue("Conformance Checker")).toBeInTheDocument();
  });
});
