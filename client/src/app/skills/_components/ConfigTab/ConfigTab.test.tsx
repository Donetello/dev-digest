/**
 * ConfigTab — the skill form: create a skill, edit it (a changed body asks for
 * a change note and creates a version), delete it. Rendered inside the real
 * SkillsLabProvider, as on the page.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";
import { ApiError } from "@/lib/api";
import { SKILLS, detailOf } from "@/test/skills-fixtures";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  del: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, replace: m.replace }) }));
vi.mock("@/lib/hooks/skills", () => ({
  useUpdateSkill: () => ({ mutate: m.update, mutateAsync: vi.fn(), isPending: false }),
  useCreateSkill: () => ({ mutate: m.create, isPending: false }),
  useDeleteSkill: () => ({ mutate: m.del, isPending: false }),
}));

import { SkillsLabProvider } from "../SkillsLabContext";
import { ConfigTab } from "./ConfigTab";

const SKILL = detailOf(SKILLS[0]!, [
  { id: "a1", name: "Security Reviewer" },
  { id: "a2", name: "Custom Mentor" },
]);

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderTab(props: Partial<React.ComponentProps<typeof ConfigTab>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <SkillsLabProvider>
          <ConfigTab skill={SKILL} enabled onToggleEnabled={vi.fn()} {...props} />
        </SkillsLabProvider>
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}

const body = () => screen.getByLabelText("Skill body");

describe("ConfigTab", () => {
  it("shows the name hint, no hint under Description, the file name and the token count", () => {
    renderTab();
    expect(screen.getByLabelText("Description")).not.toHaveAccessibleDescription();
    expect(screen.getByLabelText("Description")).toHaveAttribute("placeholder", messages.config.descriptionPlaceholder);
    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(messages.config.nameHint);
    expect(screen.getByText("pr-quality-rubric.md")).toBeInTheDocument();
    // "# PR Quality Rubric\n\nEvaluate the pull request." = 47 chars → ceil(47/4) = 12
    expect(screen.getByText("12 tokens")).toBeInTheDocument();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save skill" })).toBeDisabled();
  });

  it("explains the body and, once it changes, which version saving creates", () => {
    renderTab();
    expect(body()).toHaveAccessibleDescription(messages.config.bodyHint);
    expect(screen.queryByText(/Saving snapshots the body as/)).not.toBeInTheDocument();
    fireEvent.change(body(), { target: { value: "# New body" } });
    expect(screen.getByText(/Saving snapshots the body as/)).toHaveTextContent("Saving snapshots the body as v6");
  });

  it("Description is required: emptying it shows an inline error and blocks saving", () => {
    renderTab();
    const description = screen.getByLabelText("Description");
    fireEvent.change(description, { target: { value: "  " } });
    expect(description).toBeInvalid();
    expect(description).toHaveAccessibleDescription(messages.config.descriptionRequired);
    expect(screen.getByRole("button", { name: "Save skill" })).toBeDisabled();
  });

  it("Delete sits in its own danger zone", () => {
    renderTab();
    expect(screen.getByText("Delete skill")).toBeInTheDocument();
    expect(screen.getByText("Removes it from all agents. This can't be undone.")).toBeInTheDocument();
  });

  it("highlights markdown heading lines of the body, also while typing", () => {
    renderTab();
    const heading = (text: string) => screen.queryByText(text, { selector: "[data-md-heading]" });
    expect(heading("# PR Quality Rubric")).toBeInTheDocument();
    expect(heading("Evaluate the pull request.")).not.toBeInTheDocument();

    fireEvent.change(body(), { target: { value: "# PR Quality Rubric\n\n## Security\n- secrets in diff" } });
    expect(heading("## Security")).toBeInTheDocument();
    expect(heading("- secrets in diff")).not.toBeInTheDocument();
  });

  it("a body edit marks the form unsaved, asks for a change note and guards closing the tab", () => {
    renderTab();
    const unload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(unload()).toBe(true);
    fireEvent.change(body(), { target: { value: "# New body" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    expect(screen.getByLabelText("Change note")).toBeInTheDocument();
    expect(unload()).toBe(false); // the browser asks before leaving
  });

  it("a description edit is unsaved but needs no change note", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Use when: flag" } });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    expect(screen.queryByLabelText("Change note")).not.toBeInTheDocument();
  });

  it("Save sends only the changed fields plus the note", () => {
    renderTab();
    fireEvent.change(body(), { target: { value: "# New body" } });
    fireEvent.change(screen.getByLabelText("Change note"), { target: { value: "Tightened scope" } });
    fireEvent.click(screen.getByRole("button", { name: "Save skill" }));
    expect(m.update).toHaveBeenCalledWith(
      { id: "s1", patch: { body: "# New body", note: "Tightened scope" } },
      expect.any(Object),
    );
  });

  it("Cancel restores the saved values", () => {
    renderTab();
    fireEvent.change(body(), { target: { value: "# New body" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(body()).toHaveValue(SKILL.body);
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
  });

  it("a 409 shows the name error as the Name field's description", () => {
    m.update.mockImplementation((_v: unknown, opts: { onError: (e: unknown) => void }) =>
      opts.onError(new ApiError("taken", 409, "conflict", { field: "name" })),
    );
    renderTab();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "secret-leakage-gate" } });
    fireEvent.click(screen.getByRole("button", { name: "Save skill" }));
    const name = screen.getByLabelText("Name");
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription(messages.config.nameTaken);
  });

  it("an invalid name blocks saving", () => {
    renderTab();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Bad Name" } });
    expect(screen.getByRole("button", { name: "Save skill" })).toBeDisabled();
  });

  it("the Enabled switch saves at once through the parent", () => {
    const onToggleEnabled = vi.fn();
    renderTab({ onToggleEnabled });
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    expect(onToggleEnabled).toHaveBeenCalledWith(false);
  });

  it("create mode has no Delete, posts the skill and opens it", () => {
    m.create.mockImplementation((_v: unknown, opts: { onSuccess: (s: { id: string; name: string }) => void }) =>
      opts.onSuccess({ id: "new1", name: "edge-cases" }),
    );
    renderTab({ skill: undefined, enabled: undefined, onToggleEnabled: undefined });
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.getByText("skill.md")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "edge-cases" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Use when tests cover typical inputs" } });
    fireEvent.change(body(), { target: { value: "# Edge cases" } });
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(m.create).toHaveBeenCalledWith(
      { name: "edge-cases", description: "Use when tests cover typical inputs", type: "rubric", body: "# Edge cases", enabled: true },
      expect.any(Object),
    );
    expect(m.push).toHaveBeenCalledWith("/skills/new1?tab=config");
  });

  it("Delete confirms with the agent count, deletes and goes back to the list", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    m.del.mockImplementation((_id: string, opts: { onSuccess: () => void }) => opts.onSuccess());
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledWith("Delete pr-quality-rubric? It will be unlinked from 2 agents.");
    expect(m.del).toHaveBeenCalledWith("s1", expect.any(Object));
    expect(m.replace).toHaveBeenCalledWith("/skills");
  });

  it("Delete does nothing when not confirmed", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(m.del).not.toHaveBeenCalled();
  });
});
