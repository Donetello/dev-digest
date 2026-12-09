import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CommunitySkill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";

const hook = vi.hoisted(() => ({
  useCommunitySkills: vi.fn(),
}));
vi.mock("@/lib/hooks/skills", () => ({ useCommunitySkills: hook.useCommunitySkills }));

import { CommunityPanel } from "./CommunityPanel";

const SKILL: CommunitySkill = {
  name: "n-plus-one-queries",
  repo: "acme/review-skills",
  stars: 1200,
  lang: "TypeScript",
  desc: "Flags N+1 query patterns.",
  tags: ["performance"],
  type: "rubric",
  body: "# N+1",
};

function result(over: Record<string, unknown> = {}) {
  return { data: [SKILL], isLoading: false, isError: false, refetch: vi.fn(), ...over };
}

function renderPanel() {
  const onClose = vi.fn();
  const onImport = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <CommunityPanel onClose={onClose} onImport={onImport} />
    </NextIntlClientProvider>,
  );
  return { onClose, onImport };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CommunityPanel", () => {
  it("lists skills with their details and imports the chosen one", () => {
    hook.useCommunitySkills.mockReturnValue(result());
    const { onImport } = renderPanel();
    const list = screen.getByRole("list", { name: "Community skills" });
    for (const text of ["n-plus-one-queries", "Flags N+1 query patterns.", "acme/review-skills", "TypeScript", "1,200"]) {
      expect(list).toHaveTextContent(text);
    }
    fireEvent.click(screen.getByRole("button", { name: "Import n-plus-one-queries" }));
    expect(onImport).toHaveBeenCalledWith(SKILL);
  });

  it("is titled Search community skills; tag chips carry a Tag icon", () => {
    hook.useCommunitySkills.mockReturnValue(result());
    renderPanel();
    expect(screen.getByText("Search community skills")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "security" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("radio", { name: "performance" }).querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("radio", { name: "TypeScript" }).querySelector("svg")).toBeNull();
  });

  it("a chip filters by tag; All languages is selected at first", () => {
    hook.useCommunitySkills.mockReturnValue(result());
    renderPanel();
    expect(screen.getByRole("radio", { name: "All languages" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "security" }));
    expect(hook.useCommunitySkills).toHaveBeenLastCalledWith(expect.objectContaining({ tag: "security", lang: null }), true);
    expect(screen.getByRole("radio", { name: "security" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "All languages" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("radio", { name: "TypeScript" }));
    expect(hook.useCommunitySkills).toHaveBeenLastCalledWith({ q: "", lang: "TypeScript", tag: null }, true);
  });

  it("typing searches and the clear button empties the query", () => {
    hook.useCommunitySkills.mockReturnValue(result());
    renderPanel();
    fireEvent.change(screen.getByRole("textbox", { name: "Search community skills" }), { target: { value: "n+1" } });
    expect(hook.useCommunitySkills).toHaveBeenLastCalledWith(expect.objectContaining({ q: "n+1" }), true);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(hook.useCommunitySkills).toHaveBeenLastCalledWith(expect.objectContaining({ q: "" }), true);
  });

  it("the search input is capped at the server's 100 characters", () => {
    hook.useCommunitySkills.mockReturnValue(result());
    renderPanel();
    expect(screen.getByRole("textbox", { name: "Search community skills" })).toHaveAttribute("maxlength", "100");
  });

  it("shows the empty text, the error with retry, and no list while loading", () => {
    hook.useCommunitySkills.mockReturnValue(result({ data: [] }));
    renderPanel();
    expect(screen.getByText("No community skills found.")).toBeInTheDocument();
    cleanup();

    const refetch = vi.fn();
    hook.useCommunitySkills.mockReturnValue(result({ data: undefined, isError: true, refetch }));
    renderPanel();
    expect(screen.getByText("Could not load community skills.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
    cleanup();

    hook.useCommunitySkills.mockReturnValue(result({ data: undefined, isLoading: true }));
    renderPanel();
    expect(screen.queryByRole("list", { name: "Community skills" })).not.toBeInTheDocument();
  });
});
