/** SkillView — /skills/:id: the skill on its ?tab= tab, or why it cannot be shown. */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { SKILLS, detailOf } from "@/test/skills-fixtures";

const m = vi.hoisted(() => ({
  replace: vi.fn(),
  search: new URLSearchParams(),
  skill: { data: undefined as unknown, isError: false, error: null as unknown, refetch: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: m.replace }),
  useSearchParams: () => m.search,
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkill: () => m.skill,
  useUpdateSkill: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useSkillVersions: () => ({ data: [], isLoading: false, isError: false }),
  useSkillVersion: () => ({ data: undefined }),
  useRestoreSkillVersion: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { SkillsLabProvider } from "../SkillsLabContext";
import { SkillView } from "./SkillView";

beforeEach(() => {
  m.replace.mockReset();
  m.search = new URLSearchParams();
  m.skill = { data: detailOf(SKILLS[0]!), isError: false, error: null, refetch: vi.fn() };
});
afterEach(cleanup);

const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <SkillsLabProvider>
          <SkillView id="s1" />
        </SkillsLabProvider>
      </ToastProvider>
    </NextIntlClientProvider>,
  );

describe("SkillView", () => {
  it("shows the header and the ?tab= tab (Config when unknown); a tab click and Run on evals write the URL", () => {
    m.search = new URLSearchParams("tab=nope");
    renderView();
    const header = screen.getByRole("group", { name: "pr-quality-rubric" });
    expect(within(header).getByText("v5")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Configuration" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Versions" }));
    expect(m.replace).toHaveBeenCalledWith("/skills/s1?tab=versions");

    fireEvent.click(within(header).getByRole("button", { name: /Run on evals/ }));
    expect(m.replace).toHaveBeenCalledWith("/skills/s1?tab=evals");
  });

  it("a deleted skill says so; another failure offers a retry", () => {
    m.skill = { data: undefined, isError: true, error: new ApiError("gone", 404), refetch: vi.fn() };
    const view = renderView();
    expect(screen.getByText(messages.detail.notFound)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retry/ })).not.toBeInTheDocument();
    view.unmount();

    m.skill = { data: undefined, isError: true, error: new ApiError("down", 0, "network_error"), refetch: vi.fn() };
    renderView();
    expect(screen.getByText(messages.detail.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(m.skill.refetch).toHaveBeenCalled();
  });
});
