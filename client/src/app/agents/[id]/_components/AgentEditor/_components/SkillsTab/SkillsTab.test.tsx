import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentSkillLink, SkillListItem } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/agents.json";
import skillMessages from "../../../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { estimateTokens } from "@/lib/estimate-tokens";
import { SKILLS } from "@/test/skills-fixtures";

const push = vi.hoisted(() => vi.fn());
const mutate = vi.hoisted(() => vi.fn());
const data = vi.hoisted(() => ({
  links: [] as AgentSkillLink[],
  skills: [] as SkillListItem[],
  saveOptions: {} as { onError?: () => void },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/hooks/agents", () => ({
  useAgentSkills: () => ({ data: data.links, isLoading: false, isError: false, refetch: vi.fn() }),
  useSetAgentSkills: (options: { onError?: () => void }) => {
    data.saveOptions = options;
    return { mutate };
  },
}));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: data.skills, isLoading: false, isError: false, refetch: vi.fn() }),
}));

import { SkillsTab } from "./SkillsTab";

const link = (skill_id: string, order: number, enabled = true): AgentSkillLink => ({
  agent_id: "a1",
  skill_id,
  order,
  enabled,
});

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages, skills: skillMessages }}>
      <ToastProvider>
        <SkillsTab agent={{ id: "a1" } as Agent} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}
const savedLinks = () => mutate.mock.lastCall?.[0];
const linked = () => screen.getByRole("list", { name: "Linked" });

beforeEach(() => {
  data.skills = SKILLS;
  data.links = [link("s1", 0), link("s3", 1)];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SkillsTab", () => {
  it("lists linked skills in order and counts only the ones that reach the prompt", () => {
    renderTab();
    const rows = within(linked()).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("pr-quality-rubric")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("phantom-api-gate")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("disabled on Skills page")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 linked enabled")).toBeInTheDocument();
    const tokens = estimateTokens(SKILLS[0]!.body);
    expect(screen.getByText(`${tokens} tokens active`)).toBeInTheDocument();
  });

  it("move, switch and unlink each save the whole list", () => {
    renderTab();
    expect(screen.getByRole("button", { name: "Move pr-quality-rubric up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move phantom-api-gate down" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Move pr-quality-rubric down" }));
    expect(savedLinks()).toEqual({
      agentId: "a1",
      links: [
        { skill_id: "s3", enabled: true },
        { skill_id: "s1", enabled: true },
      ],
    });

    fireEvent.click(screen.getByRole("switch", { name: "Use phantom-api-gate for this agent" }));
    expect(savedLinks().links).toEqual([
      { skill_id: "s1", enabled: true },
      { skill_id: "s3", enabled: false },
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Unlink pr-quality-rubric" }));
    expect(savedLinks().links).toEqual([{ skill_id: "s3", enabled: true }]);
  });

  it("dragging a row onto another moves it there", () => {
    renderTab();
    const [first, second] = within(linked()).getAllByRole("listitem");
    fireEvent.dragStart(first!);
    fireEvent.dragOver(second!);
    fireEvent.drop(second!);
    expect(savedLinks().links).toEqual([
      { skill_id: "s3", enabled: true },
      { skill_id: "s1", enabled: true },
    ]);
  });

  it("filters the available skills and links one at the end, switched on", () => {
    data.links = [link("s1", 0)];
    const view = renderTab();
    const available = screen.getByRole("list", { name: "Available skills" });
    expect(within(available).getAllByRole("listitem")).toHaveLength(2);

    fireEvent.change(screen.getByRole("textbox", { name: "Filter skills…" }), { target: { value: "secret" } });
    expect(within(available).getByText("secret-leakage-gate")).toBeInTheDocument();
    expect(within(available).queryByText("phantom-api-gate")).not.toBeInTheDocument();

    fireEvent.click(within(available).getByRole("button", { name: "Link secret-leakage-gate" }));
    expect(savedLinks().links).toEqual([
      { skill_id: "s1", enabled: true },
      { skill_id: "s2", enabled: true },
    ]);

    data.links = [link("s1", 0), link("s2", 1), link("s3", 2)];
    view.unmount();
    renderTab();
    expect(screen.getByText("Every skill is already linked.")).toBeInTheDocument();
  });

  it("with no skills in the workspace it points to the Skills page, and a failed save shows a toast", async () => {
    data.skills = [];
    data.links = [];
    const view = renderTab();
    expect(screen.getByText("No skills exist yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Manage skills" }));
    expect(push).toHaveBeenCalledWith("/skills");
    view.unmount();

    data.skills = SKILLS;
    mutate.mockImplementation(() => data.saveOptions.onError?.()); // the save fails
    renderTab();
    expect(screen.getByText("No skills linked yet. Link one below.")).toBeInTheDocument();
    const available = screen.getByRole("list", { name: "Available skills" });
    fireEvent.click(within(available).getByRole("button", { name: "Link pr-quality-rubric" }));
    expect(await screen.findByText("Could not save this agent's skills.")).toBeInTheDocument();
  });
});
