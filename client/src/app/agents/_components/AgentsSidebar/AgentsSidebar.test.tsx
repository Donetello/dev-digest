import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { AgentListItem } from "@devdigest/shared";
import messages from "../../../../../messages/en/agents.json";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  update: vi.fn(),
  params: {} as { id?: string },
  search: new URLSearchParams(),
  agents: [] as unknown[],
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: vi.fn() }),
  useParams: () => m.params,
  useSearchParams: () => m.search,
}));
vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: m.agents, isLoading: false, isError: false, refetch: vi.fn() }),
  useUpdateAgent: () => ({ mutate: m.update }),
  useCreateAgent: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { AgentsSidebar } from "./AgentsSidebar";

const agent = (id: string, name: string, description: string): AgentListItem =>
  ({
    id,
    name,
    description,
    provider: "openai",
    model: "gpt-4.1",
    system_prompt: "",
    output_schema: null,
    strategy: "single-pass",
    ci_fail_on: "critical",
    repo_intel: true,
    enabled: true,
    version: 1,
    skill_count: 2,
  }) as AgentListItem;

beforeEach(() => {
  m.agents = [agent("ag1", "Security Reviewer", "Flags secrets"), agent("ag2", "Mentor", "Gentle review")];
  m.params = { id: "ag1" };
  m.search = new URLSearchParams("tab=skills");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderSidebar = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <AgentsSidebar />
    </NextIntlClientProvider>,
  );
const list = () => screen.getByRole("list", { name: "Agents" });

describe("AgentsSidebar", () => {
  it("lists agents, marks the open one and opens another on the same tab", () => {
    renderSidebar();
    expect(within(list()).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Security Reviewer" })).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "Mentor" }));
    expect(m.push).toHaveBeenCalledWith("/agents/ag2?tab=skills");
  });

  it("search filters the list; no match shows a line, not the empty state", () => {
    renderSidebar();
    fireEvent.change(screen.getByPlaceholderText("Search agents…"), { target: { value: "gentle" } });
    expect(within(list()).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(screen.getByPlaceholderText("Search agents…"), { target: { value: "zzz" } });
    expect(screen.getByText("No agents match “zzz”.")).toBeInTheDocument();
    expect(screen.queryByText("No agents yet")).not.toBeInTheDocument();
  });

  it("the card switch saves at once", () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("switch", { name: "Enable Mentor" }));
    expect(m.update).toHaveBeenCalledWith({ id: "ag2", patch: { enabled: false } });
  });

  it("Add Agent offers Create from scratch, a divider and the templates; a template pre-fills the name", () => {
    renderSidebar();
    fireEvent.click(screen.getByRole("button", { name: "Add Agent" }));
    expect(screen.getByRole("button", { name: "Create from scratch" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Architecture Reviewer" }));
    expect(screen.getByDisplayValue("Architecture Reviewer")).toBeInTheDocument();
  });
});
