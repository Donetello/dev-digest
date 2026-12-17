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
const list = () => screen.getByRole("list", { name: "Skills" });
const rowNames = () => within(list()).getAllByRole("listitem").map((li) => within(li).getByRole("checkbox").getAttribute("aria-label"));
const box = (name: string) => screen.getByRole("checkbox", { name: `Use ${name} for this agent` });

beforeEach(() => {
  data.skills = SKILLS;
  data.links = [link("s1", 0), link("s3", 1)];
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("SkillsTab", () => {
  it("lists every skill, linked first in prompt order; the badge counts checked of all skills", () => {
    renderTab();
    expect(rowNames()).toEqual([
      "Use pr-quality-rubric for this agent",
      "Use phantom-api-gate for this agent",
      "Use secret-leakage-gate for this agent",
    ]);
    expect(box("pr-quality-rubric")).toBeChecked();
    expect(box("phantom-api-gate")).toBeChecked();
    expect(box("secret-leakage-gate")).not.toBeChecked();
    expect(screen.getByText("2 of 3 enabled")).toBeInTheDocument();
    expect(screen.getByText("disabled on Skills page")).toBeInTheDocument();
    expect(screen.getByText(/Drag to reorder\.$/)).toBeInTheDocument();
    const tokens = estimateTokens(SKILLS[0]!.body); // phantom-api-gate is off on the Skills page
    expect(screen.getByText(`${tokens} tokens active`)).toBeInTheDocument();
  });

  it("checking an unlinked skill links it at the end, switched on", () => {
    renderTab();
    fireEvent.click(box("secret-leakage-gate"));
    expect(savedLinks()).toEqual({
      agentId: "a1",
      links: [
        { skill_id: "s1", enabled: true },
        { skill_id: "s3", enabled: true },
        { skill_id: "s2", enabled: true },
      ],
    });
  });

  it("checking a linked-but-off skill switches it on in place; unchecking unlinks", () => {
    data.links = [link("s1", 0), link("s3", 1, false)];
    renderTab();
    expect(box("phantom-api-gate")).not.toBeChecked();
    expect(screen.getByText("1 of 3 enabled")).toBeInTheDocument();
    fireEvent.click(box("phantom-api-gate"));
    expect(savedLinks().links).toEqual([
      { skill_id: "s1", enabled: true },
      { skill_id: "s3", enabled: true },
    ]);
    fireEvent.click(box("pr-quality-rubric"));
    expect(savedLinks().links).toEqual([{ skill_id: "s3", enabled: false }]);
  });

  it("up/down move linked skills; unlinked ones have no order controls", () => {
    renderTab();
    expect(screen.getByRole("button", { name: "Move pr-quality-rubric up" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "Move phantom-api-gate down" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("button", { name: "Move secret-leakage-gate up" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move pr-quality-rubric down" }));
    expect(savedLinks().links).toEqual([
      { skill_id: "s3", enabled: true },
      { skill_id: "s1", enabled: true },
    ]);
  });

  it("up/down at the ends of the list stay focusable and ignore presses", () => {
    renderTab();
    const up = screen.getByRole("button", { name: "Move pr-quality-rubric up" });
    const down = screen.getByRole("button", { name: "Move phantom-api-gate down" });
    for (const button of [up, down]) {
      button.focus();
      expect(button).not.toBeDisabled(); // a disabled button would drop the keyboard focus
      fireEvent.click(button);
      expect(button).toHaveFocus();
    }
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Move pr-quality-rubric down" })).not.toHaveAttribute("aria-disabled");
  });

  it("dragging a linked row onto another moves it there; dropping on an unlinked row does nothing", () => {
    renderTab();
    const [first, second, third] = within(list()).getAllByRole("listitem");
    expect(third).not.toHaveAttribute("draggable", "true");
    fireEvent.dragStart(first!);
    fireEvent.dragOver(third!);
    fireEvent.drop(third!);
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.dragStart(first!);
    fireEvent.dragOver(second!);
    fireEvent.drop(second!);
    expect(savedLinks().links).toEqual([
      { skill_id: "s3", enabled: true },
      { skill_id: "s1", enabled: true },
    ]);
  });

  it("the header filter narrows the whole list", () => {
    renderTab();
    const filter = screen.getByRole("textbox", { name: "Filter skills" });
    expect(filter).toHaveAttribute("placeholder", "Filter skills…");
    fireEvent.change(filter, { target: { value: "secret" } });
    expect(rowNames()).toEqual(["Use secret-leakage-gate for this agent"]);
    fireEvent.change(filter, { target: { value: "zzz" } });
    expect(screen.getByText("No skills match “zzz”.")).toBeInTheDocument();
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
    fireEvent.click(box("secret-leakage-gate"));
    expect(await screen.findByText("Could not save this agent's skills.")).toBeInTheDocument();
  });
});
