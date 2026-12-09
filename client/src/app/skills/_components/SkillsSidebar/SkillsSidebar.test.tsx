/**
 * SkillsSidebar — the skill list of the Skills Lab, rendered with the real
 * SkillsLabProvider (as in the route layout). Only the data hooks and Next's
 * router are replaced.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { SKILLS } from "@/test/skills-fixtures";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  params: {} as { id?: string },
  search: new URLSearchParams(),
  updateAsync: vi.fn(),
  linkClick: vi.fn(),
  skills: { data: [] as unknown[] | undefined, isLoading: false, isError: false, refetch: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push, replace: m.replace }),
  useSearchParams: () => m.search,
  useParams: () => m.params,
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => m.skills,
  useUpdateSkill: () => ({ mutate: vi.fn(), mutateAsync: m.updateAsync, isPending: false }),
  useCreateSkill: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteSkill: () => ({ mutate: vi.fn(), isPending: false }),
  usePreviewSkillImport: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { SkillsLabProvider } from "../SkillsLabContext";
import { NewSkillView } from "../NewSkillView";
import { SkillsSidebar } from "./SkillsSidebar";

beforeEach(() => {
  m.push.mockReset();
  m.replace.mockReset();
  m.linkClick.mockReset();
  m.updateAsync.mockReset().mockResolvedValue({});
  m.params = { id: "s1" };
  m.search = new URLSearchParams();
  m.skills = { data: SKILLS, isLoading: false, isError: false, refetch: vi.fn() };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The sidebar as the layout mounts it; `withForm` adds the new-skill form and an in-app next/link. */
function renderLab({ withForm = false } = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <SkillsLabProvider>
          <SkillsSidebar />
          {withForm && (
            <>
              {/* An in-app link like the shell's sidebar ones; jsdom cannot navigate, so record the click. */}
              <Link
                href="/agents"
                onClick={(e) => {
                  e.preventDefault();
                  m.linkClick();
                }}
              >
                Agents
              </Link>
              <NewSkillView />
            </>
          )}
        </SkillsLabProvider>
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

const card = (name: string) => screen.getByRole("button", { name });
const cards = () => within(screen.getByRole("list", { name: "Skills" })).getAllByRole("listitem");

describe("SkillsSidebar", () => {
  it("lists the skills, filters by search and opens another skill on the same tab", () => {
    m.search = new URLSearchParams("tab=preview");
    renderLab();
    expect(cards()).toHaveLength(3);
    expect(card("pr-quality-rubric")).toHaveAttribute("aria-current", "true");

    fireEvent.change(screen.getByRole("textbox", { name: "Search skills" }), { target: { value: "secret" } });
    expect(cards()).toHaveLength(1);
    fireEvent.change(screen.getByRole("textbox", { name: "Search skills" }), { target: { value: "zzz" } });
    expect(screen.getByText("No skills match “zzz”.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Search skills" }), { target: { value: "" } });

    fireEvent.click(card("secret-leakage-gate"));
    expect(m.push).toHaveBeenCalledWith("/skills/s2?tab=preview");
    fireEvent.click(card("pr-quality-rubric")); // already open: no navigation
    expect(m.push).toHaveBeenCalledTimes(1);
  });

  it("a failed list load offers a retry", () => {
    m.skills = { data: undefined, isLoading: false, isError: true, refetch: vi.fn() };
    renderLab();
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(m.skills.refetch).toHaveBeenCalled();
  });

  it("each switch flips at once and rolls back only on its own failure, with a toast", async () => {
    let failA!: (e: Error) => void;
    let okB!: (v: unknown) => void;
    m.updateAsync
      .mockReturnValueOnce(new Promise((_r, rej) => (failA = rej)))
      .mockReturnValueOnce(new Promise((res) => (okB = res)));
    renderLab();
    const a = screen.getByRole("switch", { name: "Enable pr-quality-rubric" });
    const b = screen.getByRole("switch", { name: "Enable secret-leakage-gate" });
    fireEvent.click(a);
    fireEvent.click(b);
    expect(m.updateAsync).toHaveBeenCalledWith({ id: "s2", patch: { enabled: false } });
    expect(a).toHaveAttribute("aria-checked", "false");
    expect(b).toHaveAttribute("aria-checked", "false");

    failA(new Error("boom"));
    expect(await screen.findByText("Could not update pr-quality-rubric.")).toBeInTheDocument();
    expect(a).toHaveAttribute("aria-checked", "true");
    expect(b).toHaveAttribute("aria-checked", "false"); // still pending

    okB({});
    // the override is dropped: the (mocked, unchanged) server value shows again
    await waitFor(() => expect(b).toHaveAttribute("aria-checked", "true"));
    expect(card("pr-quality-rubric")).toBeInTheDocument(); // the switch never selected its card
    expect(m.push).not.toHaveBeenCalled();
  });

  it("with unsaved edits, a card, Add Skill and an in-app link all ask before leaving", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    m.params = {};
    renderLab({ withForm: true });
    fireEvent.click(screen.getByText("Agents"));
    expect(m.linkClick).toHaveBeenCalledTimes(1); // nothing typed yet: no question
    expect(confirm).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "edge-cases" } });
    fireEvent.click(card("secret-leakage-gate"));
    fireEvent.click(screen.getByRole("button", { name: "Add Skill" }));
    fireEvent.click(screen.getByRole("button", { name: "Create from scratch" }));
    fireEvent.click(screen.getByText("Agents"));
    expect(confirm).toHaveBeenCalledTimes(3);
    expect(confirm).toHaveBeenLastCalledWith(messages.page.unsavedConfirm);
    expect(m.push).not.toHaveBeenCalled();
    expect(m.linkClick).toHaveBeenCalledTimes(1);

    confirm.mockReturnValue(true);
    fireEvent.click(card("secret-leakage-gate"));
    expect(m.push).toHaveBeenCalledWith("/skills/s2?tab=config");
    fireEvent.click(screen.getByText("Agents"));
    expect(m.linkClick).toHaveBeenCalledTimes(2);
  });
});
