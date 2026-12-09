import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillImportPreview, SkillListItem } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";
import { ToastProvider } from "@/lib/toast";
import { SKILLS } from "@/test/skills-fixtures";

const push = vi.hoisted(() => vi.fn());
const mutate = vi.hoisted(() => vi.fn());
const data = vi.hoisted(() => ({ skills: [] as SkillListItem[] }));
const refetch = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/hooks/skills", () => ({
  useSkills: () => ({ data: data.skills, isLoading: false, isError: false, refetch }),
  useCreateSkill: () => ({ mutate, isPending: false }),
}));

import { ImportSkillModal } from "./ImportSkillModal";

const PREVIEW: SkillImportPreview = {
  name: "edge-cases",
  description: "Use when reviewing: flag unhandled edge cases.",
  type: "convention",
  body: "# Edge cases\n\nCheck the boundaries.",
  warnings: ["name_from_heading"],
  ignored_files: ["scripts/run.sh"],
};

const onClose = vi.fn();

function renderModal(preview: SkillImportPreview = PREVIEW, source: "imported_file" | "community" = "community") {
  return render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ToastProvider>
        <ImportSkillModal preview={preview} source={source} onClose={onClose} />
      </ToastProvider>
    </NextIntlClientProvider>,
  );
}
const save = () => screen.getByRole("button", { name: "Save skill" });
const nameInput = () => screen.getByRole("textbox", { name: "Name" });

beforeEach(() => {
  data.skills = SKILLS;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ImportSkillModal", () => {
  it("shows the preview with the trust banner, ignored files and warnings", () => {
    renderModal();
    expect(nameInput()).toHaveValue("edge-cases");
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue(PREVIEW.description);
    expect(screen.getByRole("combobox", { name: "Type" })).toHaveValue("convention");
    expect(screen.getByRole("note")).toHaveTextContent(
      "This skill's text will be inserted into your agents' prompts. Read it before saving — an imported skill is someone else's instructions.",
    );
    const ignored = screen.getByRole("list", { name: "Ignored files (not extracted, not executed)" });
    expect(within(ignored).getByText("scripts/run.sh")).toBeInTheDocument();
    expect(screen.getByText("No name in the file; the first heading was used as the name.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Edge cases" })).toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it("a taken name gets a hint, Save is disabled, and the hint applies", () => {
    data.skills = [
      { ...SKILLS[0]!, id: "t1", name: "Edge-Cases" },
      { ...SKILLS[1]!, id: "t2", name: "edge-cases-2" },
    ];
    renderModal();
    expect(nameInput()).toHaveAccessibleDescription(/already exists/);
    expect(save()).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Use edge-cases-3" }));
    expect(nameInput()).toHaveValue("edge-cases-3");
    expect(save()).toBeEnabled();
  });

  it("an over-long description shows an inline error, blocks Save, and editing it down re-enables Save", () => {
    renderModal({ ...PREVIEW, description: "d".repeat(301), warnings: ["description_too_long"] });
    const field = screen.getByRole("textbox", { name: "Description" });
    expect(field).toHaveAccessibleDescription(/longer than 300 characters/);
    expect(save()).toBeDisabled();
    fireEvent.change(field, { target: { value: "d".repeat(300) } });
    expect(save()).toBeEnabled();
    expect(field).not.toHaveAccessibleDescription(/longer than 300 characters/);
  });

  it("the description_too_long warning asks the user to shorten it", () => {
    renderModal({ ...PREVIEW, description: "d".repeat(301), warnings: ["description_too_long"] });
    expect(screen.getByRole("list", { name: "Import warnings" })).toHaveTextContent(/must be shortened before saving/);
  });

  it("an empty description shows an inline error", () => {
    renderModal({ ...PREVIEW, description: "", warnings: ["description_missing"] });
    expect(screen.getByRole("textbox", { name: "Description" })).toHaveAccessibleDescription(/Enter a description/);
    expect(save()).toBeDisabled();
  });

  it("an invalid name shows an inline error and the taken-name error keeps priority", () => {
    renderModal({ ...PREVIEW, name: "Bad Name!", warnings: ["name_adjusted"] });
    expect(nameInput()).toHaveAccessibleDescription(/Invalid name/);
    expect(save()).toBeDisabled();
    cleanup();
    data.skills = [{ ...SKILLS[0]!, id: "t1", name: "Bad Name!" }];
    renderModal({ ...PREVIEW, name: "Bad Name!", warnings: [] });
    expect(nameInput()).toHaveAccessibleDescription(/already exists/);
  });

  it("the body label points at a real labelled region", () => {
    renderModal();
    expect(screen.getByRole("region", { name: "Skill body" })).toBeInTheDocument();
  });

  it("lists ignored files with duplicate names without key warnings", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    renderModal({ ...PREVIEW, ignored_files: ["a/x.sh", "a/x.sh"] });
    expect(spy.mock.calls.filter((c) => String(c[0]).includes("same key"))).toEqual([]);
    spy.mockRestore();
  });

  it("a 409 refetches the skills list so the suggestion is fresh", () => {
    renderModal();
    mutate.mockImplementationOnce((_input, options) => options.onError(new ApiError("conflict", 409)));
    fireEvent.click(save());
    expect(refetch).toHaveBeenCalled();
  });

  it("a too-long body blocks Save and explains why", () => {
    renderModal({ ...PREVIEW, body: "x".repeat(20_001), warnings: ["body_too_long"] });
    expect(save()).toBeDisabled();
    expect(screen.getByText(/shorten it in the source file and import again/)).toBeInTheDocument();
  });

  it("Save creates the import and opens it; a 409 shows the error at the name field", () => {
    renderModal();
    mutate.mockImplementationOnce((_input, options) => options.onError(new ApiError("conflict", 409)));
    fireEvent.click(save());
    expect(mutate.mock.lastCall![0]).toEqual({
      name: "edge-cases",
      description: PREVIEW.description,
      type: "convention",
      body: PREVIEW.body,
      source: "community",
    });
    expect(nameInput()).toHaveAccessibleDescription(/already exists/);
    expect(save()).toBeDisabled();
    expect(push).not.toHaveBeenCalled();

    fireEvent.change(nameInput(), { target: { value: "edge-cases-new" } });
    mutate.mockImplementationOnce((_input, options) => options.onSuccess({ id: "new-id" }));
    fireEvent.click(save());
    expect(push).toHaveBeenCalledWith("/skills/new-id");
    expect(onClose).toHaveBeenCalled();
  });
});
