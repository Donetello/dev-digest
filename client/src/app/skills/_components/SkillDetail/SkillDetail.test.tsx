/** SkillDetail — tabs of one skill; an unsaved Config draft survives a tab switch. */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { SKILLS, detailOf } from "@/test/skills-fixtures";
import type { SkillTab } from "../../constants";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useSkillVersions: () => ({ data: [], isLoading: false, isError: false }),
  useSkillVersion: () => ({ data: undefined }),
  useRestoreSkillVersion: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@/lib/hooks/agents", () => ({
  useAgents: () => ({ data: [], isLoading: false }),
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
    data: { attached: [{ path: "specs/a.md", state: "ok", tokens: 5 }], tokens_total: 5 },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useSetAttachedContext: () => ({ mutate: vi.fn() }),
}));
vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({ activeRepo: { id: "r1", full_name: "acme/api" }, reposLoaded: true }),
}));

import contextMessages from "../../../../../messages/en/context.json";
import evalMessages from "../../../../../messages/en/eval.json";
import { SkillsLabProvider } from "../SkillsLabContext";
import { SkillDetail } from "./SkillDetail";

afterEach(cleanup);

const SKILL = detailOf(SKILLS[0]!);

function ui(tab: SkillTab, onTabChange: (tab: SkillTab) => void = () => {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ skills: messages, context: contextMessages, eval: evalMessages }}>
      <ToastProvider>
        <SkillsLabProvider>
          <SkillDetail skill={SKILL} tab={tab} onTabChange={onTabChange} enabled onToggleEnabled={() => {}} />
        </SkillsLabProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}

describe("SkillDetail", () => {
  it("Run on evals is an active button that opens the Evals tab", () => {
    const onTabChange = vi.fn();
    render(ui("config", onTabChange));
    const run = screen.getByRole("button", { name: messages.detail.runOnEvals });
    expect(run).toBeEnabled();
    fireEvent.click(run);
    expect(onTabChange).toHaveBeenCalledWith("evals");
  });

  it("the Evals tab shows the skill's eval panel (empty state, no dashboard link)", () => {
    render(ui("evals"));
    expect(screen.getByRole("heading", { name: "Eval metrics" })).toBeInTheDocument();
    expect(screen.getByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByText("Create one to assert this skill's expected findings on a sample diff.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /dashboard/ })).toBeNull();
  });

  it("has a Context tab after Config with its own title, badge and no strategy hint or From skills", () => {
    render(ui("context"));
    const tabs = screen.getAllByRole("button").map((x) => x.textContent?.trim());
    expect(tabs.indexOf("Context")).toBe(tabs.indexOf("Config") + 1);
    expect(screen.getByRole("heading", { name: "Project context to use" })).toBeInTheDocument();
    expect(screen.getByText("1 attached")).toBeInTheDocument();
    expect(screen.getByText("Documents of acme/api. Any agent using this skill inherits these documents.")).toBeInTheDocument();
    expect(screen.queryByText("From skills")).toBeNull();
    expect(screen.queryByText(/one request per changed file/)).toBeNull();
  });

  it("keeps unsaved Config edits when the user looks at another tab and comes back", () => {
    const view = render(ui("config"));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "edited-name" } });

    view.rerender(ui("preview"));
    expect(screen.getByText(messages.preview.subtitle)).toBeInTheDocument();
    expect(screen.queryByLabelText("Name")).not.toBeVisible();

    view.rerender(ui("config"));
    expect(screen.getByLabelText("Name")).toHaveValue("edited-name");
  });
});
