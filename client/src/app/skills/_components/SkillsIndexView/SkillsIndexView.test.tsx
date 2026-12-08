import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { SKILLS } from "@/test/skills-fixtures";

const m = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), search: new URLSearchParams(), skills: [] as unknown[] }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: m.replace }),
  useSearchParams: () => m.search,
}));
vi.mock("@/lib/hooks/skills", () => ({ useSkills: () => ({ data: m.skills }) }));

import { SkillsIndexView } from "./SkillsIndexView";

beforeEach(() => {
  m.push.mockReset();
  m.replace.mockReset();
  m.search = new URLSearchParams();
});
afterEach(cleanup);

const renderView = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillsIndexView />
    </NextIntlClientProvider>,
  );

describe("SkillsIndexView", () => {
  it("opens the first skill, keeping the tab", () => {
    m.skills = SKILLS;
    m.search = new URLSearchParams("tab=versions");
    renderView();
    expect(m.replace).toHaveBeenCalledWith("/skills/s1?tab=versions");
  });

  it("with no skills shows the empty state, whose button opens the new-skill form", () => {
    m.skills = [];
    renderView();
    expect(m.replace).not.toHaveBeenCalled();
    expect(screen.getByText(messages.page.empty.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: messages.page.empty.cta }));
    expect(m.push).toHaveBeenCalledWith("/skills/new");
  });
});
