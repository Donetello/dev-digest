import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { CommunitySkill, SkillImportPreview } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/toast", () => ({
  useToast: () => ({ toast: vi.fn(), success: vi.fn(), error: mocks.toastError, info: vi.fn() }),
}));
vi.mock("@/lib/hooks/skills", () => ({
  usePreviewSkillImport: () => ({ mutate: mocks.mutate, isPending: false }),
}));
vi.mock("../CommunityPanel", () => ({
  CommunityPanel: ({ onImport, onClose }: { onImport: (s: CommunitySkill) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="community panel">
      <button onClick={() => onImport(COMMUNITY)}>pick community</button>
      <button onClick={onClose}>close panel</button>
    </div>
  ),
}));
vi.mock("../ImportUrlModal", () => ({
  ImportUrlModal: ({ onPreview, onClose }: { onPreview: (p: SkillImportPreview) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="url modal">
      <button onClick={() => onPreview(PREVIEW)}>preview url</button>
      <button onClick={onClose}>close url</button>
    </div>
  ),
}));
vi.mock("../ImportSkillModal", () => ({
  ImportSkillModal: ({ preview, source }: { preview: SkillImportPreview; source: string }) => (
    <div role="dialog" aria-label="import modal">
      {preview.name}|{source}
    </div>
  ),
}));

const COMMUNITY: CommunitySkill = {
  name: "n-plus-one-queries",
  repo: "acme/x",
  stars: 3,
  lang: "TypeScript",
  desc: "Flags N+1.",
  tags: [],
  type: "rubric",
  body: "# body",
};
const PREVIEW: SkillImportPreview = {
  name: "edge-cases",
  description: "d",
  type: "convention",
  body: "# b",
  warnings: [],
  ignored_files: [],
};

import { AddSkillButton } from "./AddSkillButton";

function renderButton(canLeave?: () => boolean) {
  const view = render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <AddSkillButton canLeave={canLeave} />
    </NextIntlClientProvider>,
  );
  const input = () => view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { input };
}
/** jsdom's File has no arrayBuffer(); give it one. */
function fileOf(text: string, name: string): File {
  const file = new File([text], name);
  Object.defineProperty(file, "arrayBuffer", { value: async () => new TextEncoder().encode(text).buffer });
  return file;
}
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Add Skill" }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("AddSkillButton", () => {
  it("is one Add Skill menu with the design's items in order; Create from scratch opens the form", () => {
    renderButton();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    openMenu();
    const items = screen.getAllByRole("button").slice(1).map((b) => b.textContent);
    expect(items).toEqual([
      "Import from file",
      "Import from URL",
      "Search community skills…",
      "Create from scratch",
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Create from scratch" }));
    expect(mocks.push).toHaveBeenCalledWith("/skills/new");
  });

  it("picks a .md file, previews it and opens the import modal as imported_file", async () => {
    const { input } = renderButton();
    expect(input()).toHaveAttribute("accept", ".md,.zip");
    fireEvent.change(input(), { target: { files: [fileOf("# hi", "skill.md")] } });
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalled());
    expect(mocks.mutate.mock.calls[0]![0]).toEqual({ file_name: "skill.md", content_base64: btoa("# hi") });
    mocks.mutate.mock.calls[0]![1].onSuccess(PREVIEW);
    expect(await screen.findByRole("dialog", { name: "import modal" })).toHaveTextContent("edge-cases|imported_file");
  });

  it("rejects an unsupported file with a toast and does not call the server", () => {
    const { input } = renderButton();
    fireEvent.change(input(), { target: { files: [new File(["x"], "x.exe")] } });
    expect(mocks.toastError).toHaveBeenCalledWith("Only .md and .zip files can be imported.");
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("turns a 422 reason into its toast and any other failure into the generic one", async () => {
    const { input } = renderButton();
    fireEvent.change(input(), { target: { files: [fileOf("x", "a.zip")] } });
    await waitFor(() => expect(mocks.mutate).toHaveBeenCalled());
    const onError = mocks.mutate.mock.calls[0]![1].onError as (e: unknown) => void;
    onError(new ApiError("bad", 422, "VALIDATION", { reason: "not_a_zip" }));
    expect(mocks.toastError).toHaveBeenLastCalledWith("The file is not a valid zip archive.");
    onError(new ApiError("boom", 500));
    expect(mocks.toastError).toHaveBeenLastCalledWith("Could not read this file. Try again.");
  });

  it("the community item opens the panel; Import there opens the modal as community", async () => {
    renderButton();
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Search community skills…" }));
    expect(screen.getByRole("dialog", { name: "community panel" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "pick community" }));
    expect(screen.queryByRole("dialog", { name: "community panel" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "import modal" })).toHaveTextContent("n-plus-one-queries|community");
  });

  it("the URL item opens the URL modal; its preview opens the import modal as imported_url", () => {
    renderButton();
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Import from URL" }));
    expect(screen.getByRole("dialog", { name: "url modal" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "preview url" }));
    expect(screen.queryByRole("dialog", { name: "url modal" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "import modal" })).toHaveTextContent("edge-cases|imported_url");
  });

  it("closing the URL modal opens nothing", () => {
    renderButton();
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Import from URL" }));
    fireEvent.click(screen.getByRole("button", { name: "close url" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("both import items stop when the user keeps their unsaved edits", () => {
    const { input } = renderButton(() => false);
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Search community skills…" }));
    expect(screen.queryByRole("dialog", { name: "community panel" })).not.toBeInTheDocument();
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Import from file" }));
    expect(click).not.toHaveBeenCalled();
    openMenu();
    fireEvent.click(screen.getByRole("button", { name: "Import from URL" }));
    expect(screen.queryByRole("dialog", { name: "url modal" })).not.toBeInTheDocument();
    expect(input()).toBeTruthy();
    click.mockRestore();
  });
});
