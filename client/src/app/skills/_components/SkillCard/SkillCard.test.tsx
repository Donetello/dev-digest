import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { SKILLS } from "@/test/skills-fixtures";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

function renderCard(props: Partial<React.ComponentProps<typeof SkillCard>> = {}) {
  const onSelect = vi.fn();
  const onToggle = vi.fn();
  const view = render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillCard skill={SKILLS[0]!} enabled selected={false} onSelect={onSelect} onToggle={onToggle} {...props} />
    </NextIntlClientProvider>,
  );
  return { onSelect, onToggle, card: view.container.firstElementChild as HTMLElement };
}

describe("SkillCard", () => {
  it("shows name, type, source and the usage line, with dashes or whole percents for the rates", () => {
    const { card } = renderCard();
    expect(screen.getByRole("button", { name: "pr-quality-rubric" })).not.toHaveAttribute("aria-current");
    for (const text of ["rubric", "Manual", "3 agents", "— pull", "— accept"]) expect(card).toHaveTextContent(text);
    cleanup();

    const rated = renderCard({ skill: { ...SKILLS[0]!, pull_rate: 0.71, accept_rate: 0.736 } });
    expect(rated.card).toHaveTextContent("71% pull");
    expect(rated.card).toHaveTextContent("74% accept");
  });

  it("the selected card is marked current; a disabled skill's switch is off", () => {
    renderCard({ skill: SKILLS[2]!, enabled: false, selected: true });
    expect(screen.getByRole("button", { name: "phantom-api-gate" })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("switch", { name: "Enable phantom-api-gate" })).toHaveAttribute("aria-checked", "false");
  });

  it("the name selects the card once; the switch toggles without selecting it", () => {
    const { onSelect, onToggle, card } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "pr-quality-rubric" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    fireEvent.click(card); // the rest of the card is a click target too
    expect(onSelect).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("switch", { name: "Enable pr-quality-rubric" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onSelect).toHaveBeenCalledTimes(2);
  });
});

describe("SkillCard needs-vetting badge", () => {
  it("shows for needs_vetting skills and not for vetted ones", () => {
    renderCard({ skill: { ...SKILLS[0]!, needs_vetting: true } });
    expect(screen.getByText("needs vetting")).toBeInTheDocument();
    cleanup();
    renderCard({ skill: { ...SKILLS[0]!, needs_vetting: false } });
    expect(screen.queryByText("needs vetting")).not.toBeInTheDocument();
  });
});
