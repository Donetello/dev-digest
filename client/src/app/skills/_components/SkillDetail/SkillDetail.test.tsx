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

import { SkillsLabProvider } from "../SkillsLabContext";
import { SkillDetail } from "./SkillDetail";

afterEach(cleanup);

const SKILL = detailOf(SKILLS[0]!);

function ui(tab: SkillTab, onTabChange: (tab: SkillTab) => void = () => {}) {
  return (
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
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
