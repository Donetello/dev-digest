import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../messages/en/skills.json";
import { SKILLS, detailOf } from "@/test/skills-fixtures";
import { StatsTab } from "./StatsTab";

afterEach(cleanup);

function renderTab(agents: { id: string; name: string }[]) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <StatsTab skill={detailOf(SKILLS[0]!, agents)} />
    </NextIntlClientProvider>,
  );
}

describe("StatsTab", () => {
  it("shows Used by from the linked agents, with Open links to them", () => {
    renderTab([
      { id: "a1", name: "Security Reviewer" },
      { id: "a2", name: "Performance Reviewer" },
      { id: "a3", name: "Custom Mentor" },
    ]);
    expect(screen.getByRole("group", { name: "Used by" })).toHaveTextContent("3 agents");
    const list = screen.getByRole("list", { name: "Agents using this skill" });
    expect(within(list).getAllByRole("link", { name: "Open" }).map((a) => a.getAttribute("href"))).toEqual([
      "/agents/a1",
      "/agents/a2",
      "/agents/a3",
    ]);
  });

  it("shows dashes for the rates until findings are attributed", () => {
    renderTab([{ id: "a1", name: "Security Reviewer" }]);
    for (const name of ["Pull frequency", "Accept rate", "Findings (30d)"]) {
      expect(screen.getByRole("group", { name })).toHaveTextContent("—");
    }
    expect(screen.getByText(messages.stats.noFindings)).toBeInTheDocument();
  });

  it("with no agent using the skill shows only the No usage yet empty state", () => {
    renderTab([]);
    expect(screen.getByText("No usage yet")).toBeInTheDocument();
    expect(
      screen.getByText("This skill isn't enabled on any agent. Add it to an agent to start collecting stats."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Used by" })).not.toBeInTheDocument();
  });
});
