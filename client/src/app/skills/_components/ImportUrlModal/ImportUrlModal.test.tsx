import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { SkillImportPreview } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { ApiError } from "@/lib/api";

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), isPending: false }));
vi.mock("@/lib/hooks/skills", () => ({
  usePreviewSkillUrlImport: () => ({ mutate: mocks.mutate, isPending: mocks.isPending }),
}));

import { ImportUrlModal } from "./ImportUrlModal";

const PREVIEW: SkillImportPreview = {
  name: "url-skill",
  description: "d",
  type: "custom",
  body: "# b",
  warnings: [],
  ignored_files: [],
};

function renderModal() {
  const onClose = vi.fn();
  const onPreview = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <ImportUrlModal onClose={onClose} onPreview={onPreview} />
    </NextIntlClientProvider>,
  );
  const input = screen.getByLabelText("URL") as HTMLInputElement;
  const submit = screen.getByRole("button", { name: "Import" });
  return { onClose, onPreview, input, submit };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.isPending = false;
});

describe("ImportUrlModal", () => {
  it("Import stays disabled until a URL is typed", () => {
    const { input, submit } = renderModal();
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: "   " } });
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: "https://x.dev/s.md" } });
    expect(submit).toBeEnabled();
  });

  it("sends the trimmed URL and hands the preview on", () => {
    const { input, submit, onPreview } = renderModal();
    fireEvent.change(input, { target: { value: "  https://x.dev/s.md  " } });
    fireEvent.click(submit);
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
    expect(mocks.mutate.mock.calls[0]![0]).toEqual({ url: "https://x.dev/s.md" });
    mocks.mutate.mock.calls[0]![1].onSuccess(PREVIEW);
    expect(onPreview).toHaveBeenCalledWith(PREVIEW);
  });

  it("Enter in the field submits too", () => {
    const { input } = renderModal();
    fireEvent.change(input, { target: { value: "https://x.dev/s.md" } });
    fireEvent.submit(input.closest("form")!);
    expect(mocks.mutate).toHaveBeenCalledTimes(1);
  });

  it("shows a 422 reason in the field, a generic message otherwise, and clears it on edit", () => {
    const { input, submit } = renderModal();
    fireEvent.change(input, { target: { value: "https://x.dev/page" } });
    fireEvent.click(submit);
    const onError = mocks.mutate.mock.calls[0]![1].onError as (e: unknown) => void;
    act(() => onError(new ApiError("bad", 422, "VALIDATION", { reason: "html_page" })));
    expect(screen.getByRole("alert")).toHaveTextContent("This link opens a web page, not a skill file.");
    expect(input).toHaveAttribute("aria-invalid", "true");
    act(() => onError(new ApiError("boom", 500)));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not import from this URL. Try again.");
    fireEvent.change(input, { target: { value: "https://x.dev/s.md" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Cancel closes without a request", () => {
    const { onClose } = renderModal();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
