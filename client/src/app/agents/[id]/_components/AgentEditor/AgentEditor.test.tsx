import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import { ToastProvider } from "../../../../../lib/toast";

const m = vi.hoisted(() => ({
  update: vi.fn(),
  del: vi.fn(),
  refetch: vi.fn(),
  replace: vi.fn(),
}));

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: m.replace }) }));
vi.mock("@/lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: m.update, isPending: false, isSuccess: false, data: undefined }),
  useDeleteAgent: () => ({ mutate: m.del, isPending: false }),
  useAgents: () => ({ data: [], refetch: m.refetch }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
}));

vi.mock("@/lib/hooks/eval", () => ({
  useEvalCases: () => ({ data: { cases: [], dataset_version: 1 }, isLoading: false, isError: false, refetch: vi.fn() }),
  useEvalRuns: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useEvalRun: () => ({ data: undefined, isError: false }),
  useStartEvalRun: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCancelEvalRun: () => ({ mutate: vi.fn() }),
  useDeleteEvalCase: () => ({ mutate: vi.fn() }),
  useCreateEvalCase: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateEvalCase: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/lib/hooks/project-context", () => ({
  useContextDocuments: () => ({
    data: { status: "ready", commit: "abc", tokens_total: 0, documents: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useAttachedContext: () => ({
    data: { attached: [], tokens_total: 0, inherited: [] },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetAttachedContext: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/api" }, reposLoaded: true }),
}));

import contextMessages from "../../../../../../messages/en/context.json";
import evalMessages from "../../../../../../messages/en/eval.json";
import { AgentEditor } from "./AgentEditor";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("Agent Editor, Context tab", () => {
  const renderContext = (agent: Agent) =>
    render(
      <NextIntlClientProvider locale="en" messages={{ agents: messages, context: contextMessages }}>
        <ToastProvider>
          <AgentEditor agent={agent} tab="context" onTab={() => {}} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );
  const MAP_REDUCE_HINT = "This agent sends one request per changed file. These documents are sent with each of them.";

  it("stands after Skills and shows the repository and the badge", () => {
    renderContext(AGENT);
    const tabs = screen.getAllByRole("button").map((x) => x.textContent?.trim());
    expect(tabs.indexOf("Context")).toBe(tabs.indexOf("Skills") + 1);
    expect(screen.getByRole("heading", { name: "Project context" })).toBeInTheDocument();
    expect(screen.getByText(/^Documents of acme\/api\./)).toBeInTheDocument();
    expect(screen.getByText("0 of 0 attached")).toBeInTheDocument();
  });

  it("shows the strategy hint for map-reduce and auto, none for single-pass", () => {
    renderContext(AGENT);
    expect(screen.queryByText(MAP_REDUCE_HINT)).toBeNull();
    cleanup();
    renderContext({ ...AGENT, strategy: "map-reduce" });
    expect(screen.getByText(MAP_REDUCE_HINT)).toBeInTheDocument();
    cleanup();
    renderContext({ ...AGENT, strategy: "auto" });
    expect(screen.getByText(/On PRs with more than 400 changed lines/)).toBeInTheDocument();
  });
});

describe("Agent Editor, Evals tab", () => {
  const renderEvals = (agent: Agent) =>
    render(
      <NextIntlClientProvider locale="en" messages={{ agents: messages, eval: evalMessages }}>
        <ToastProvider>
          <AgentEditor agent={agent} tab="evals" onTab={() => {}} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );

  it("is listed after Context and shows the eval panel with a link to the full dashboard", () => {
    renderEvals(AGENT);
    const tabs = screen.getAllByRole("button").map((x) => x.textContent?.trim());
    expect(tabs.indexOf("Evals")).toBe(tabs.indexOf("Context") + 1);
    expect(screen.getByRole("heading", { name: "Eval metrics" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View full dashboard →" })).toHaveAttribute("href", "/eval/ag1");
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
  });

  it("selecting the tab calls onTab with evals", () => {
    const onTab = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ agents: messages, eval: evalMessages }}>
        <ToastProvider>
          <AgentEditor agent={AGENT} tab="config" onTab={onTab} />
        </ToastProvider>
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Evals" }));
    expect(onTab).toHaveBeenCalledWith("evals");
  });
});

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("shows the other agent's values when the editor switches to another agent", () => {
    const intl = (ui: React.ReactElement) => (
      <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    );
    const { rerender } = render(intl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />));
    expect(screen.getByDisplayValue("Security Reviewer")).toBeInTheDocument();

    const other: Agent = { ...AGENT, id: "ag2", name: "Style Reviewer", system_prompt: "You check style." };
    rerender(intl(<AgentEditor agent={other} tab="config" onTab={() => {}} />));
    expect(screen.getByDisplayValue("Style Reviewer")).toBeInTheDocument();
    expect(screen.getByDisplayValue("You check style.")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("Security Reviewer")).not.toBeInTheDocument();
  });

  it("orders fields as the design, then an Advanced group with the rest", () => {
    const { container } = renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    const labels = [...container.querySelectorAll("label, h3")].map((l) => l.textContent?.replace("*", "").trim());
    const order = [
      "Name",
      "Description",
      "Model",
      "System prompt",
      "Output schema",
      "Advanced",
      "Provider",
      "Review strategy",
      "CI gate",
    ];
    expect(labels.filter((l) => order.includes(l!))).toEqual(order);
  });

  it("counts the system prompt's tokens against 8,000", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    // "You are a security reviewer." = 28 chars → 7 tokens
    expect(screen.getByText("7 / 8,000 tokens")).toBeInTheDocument();
  });

  it("Cancel resets the draft", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(cancel).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Security Reviewer"), { target: { value: "Renamed" } });
    expect(cancel).toBeEnabled();
    fireEvent.click(cancel);
    expect(screen.getByDisplayValue("Security Reviewer")).toBeInTheDocument();
  });

  it("Enabled saves at once; Save agent does not send it", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    expect(m.update).toHaveBeenCalledWith({ id: "ag1", patch: { enabled: false } }, expect.any(Object));
    expect(screen.getByRole("switch", { name: "Enabled" })).toHaveAttribute("aria-checked", "false");

    fireEvent.click(screen.getByRole("button", { name: "Save agent" }));
    const patch = m.update.mock.lastCall![0].patch;
    expect(patch).toMatchObject({ name: "Security Reviewer", model: "gpt-4.1" });
    expect(patch).not.toHaveProperty("enabled");
  });

  it("Delete in the danger zone confirms, deletes, refreshes the list and goes to /agents", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    m.del.mockImplementation((_id: string, opts: { onSuccess: () => void }) => opts.onSuccess());
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Delete agent")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledWith('Delete agent "Security Reviewer"? This cannot be undone.');
    expect(m.del).toHaveBeenCalledWith("ag1", expect.any(Object));
    await vi.waitFor(() => expect(m.replace).toHaveBeenCalledWith("/agents"));
  });
});
