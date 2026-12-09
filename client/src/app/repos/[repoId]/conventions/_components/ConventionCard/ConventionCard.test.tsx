import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ConventionCandidate } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/conventions.json";
import { ConventionCard } from "./ConventionCard";

const REPO = { full_name: "acme/payments-api", default_branch: "main" };

function cand(over: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Use Result types",
    evidence_path: "src/a.ts",
    evidence_snippet: "return ok(x);",
    confidence: 0.5,
    accepted: false,
    rejected: false,
    category: "errors",
    evidence_start_line: 3,
    evidence_end_line: 5,
    ...over,
  };
}

function renderCard(
  candidate: ConventionCandidate,
  busy = false,
  repo: typeof REPO | null = REPO,
  onSaveRule: (rule: string) => Promise<void> = vi.fn(async () => {}),
) {
  const onDecide = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ conventions: messages }}>
      <ConventionCard candidate={candidate} repo={repo} onDecide={onDecide} onSaveRule={onSaveRule} busy={busy} />
    </NextIntlClientProvider>,
  );
  return { onDecide, onSaveRule };
}

afterEach(cleanup);

describe("ConventionCard", () => {
  it("shows rule, category, evidence, snippet and confidence", () => {
    renderCard(cand());
    expect(screen.getByText("Use Result types")).toBeInTheDocument();
    expect(screen.getByText("errors")).toBeInTheDocument();
    expect(screen.getByText("Confidence")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("return ok(x);").tagName).toBe("PRE");
    const link = screen.getByRole("link", { name: /src\/a\.ts:3-5/ });
    expect(link).toHaveAttribute("href", "https://github.com/acme/payments-api/blob/main/src/a.ts#L3-L5");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("Accept decides 'accepted'; an accepted card shows 'Accepted' and clicking it returns to 'pending'", () => {
    const first = renderCard(cand());
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(first.onDecide).toHaveBeenCalledWith("accepted");
    cleanup();
    const second = renderCard(cand({ accepted: true }));
    const accepted = screen.getByRole("button", { name: "Accepted" });
    expect(accepted).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    fireEvent.click(accepted);
    expect(second.onDecide).toHaveBeenCalledWith("pending");
  });

  it("a rejected card shows the Rejected badge", () => {
    renderCard(cand({ rejected: true }));
    expect(screen.getByText("Rejected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toHaveAttribute("aria-pressed", "true");
  });

  it("Copy puts the snippet on the clipboard", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderCard(cand());
    fireEvent.click(screen.getByRole("button", { name: "Copy snippet" }));
    expect(writeText).toHaveBeenCalledWith("return ok(x);");
    expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
  });

  it("Reject decides 'rejected'", () => {
    const { onDecide } = renderCard(cand());
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onDecide).toHaveBeenCalledWith("rejected");
  });

  it("edits the rule: Save is disabled while blank or unchanged", () => {
    const { onSaveRule } = renderCard(cand());
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    const box = screen.getByRole("textbox", { name: "Rule" });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(box, { target: { value: "   " } });
    expect(save).toBeDisabled();
    fireEvent.change(box, { target: { value: "Always use Result" } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(onSaveRule).toHaveBeenCalledWith("Always use Result");
  });

  it("a successful save closes the editor; a failed one keeps it open with the typed text", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("nope")).mockResolvedValueOnce(undefined);
    renderCard(cand(), false, REPO, save);
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Rule" }), { target: { value: "Edited rule" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((screen.getByRole("textbox", { name: "Rule" }) as HTMLTextAreaElement).value).toBe("Edited rule");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(screen.queryByRole("textbox", { name: "Rule" })).toBeNull());
  });

  it("the evidence link is labelled GitHub", () => {
    renderCard(cand());
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/main/src/a.ts#L3-L5",
    );
  });

  it("clicking the rule text opens the editor", () => {
    renderCard(cand());
    fireEvent.click(screen.getByText("Use Result types"));
    expect(screen.getByRole("textbox", { name: "Rule" })).toHaveValue("Use Result types");
  });

  it("a busy card does not open the editor from the rule text", () => {
    renderCard(cand(), true);
    fireEvent.click(screen.getByText("Use Result types"));
    expect(screen.queryByRole("textbox", { name: "Rule" })).toBeNull();
  });

  it("the rule editor is capped at 500 characters", () => {
    renderCard(cand());
    fireEvent.click(screen.getByRole("button", { name: "Edit rule" }));
    expect(screen.getByRole("textbox", { name: "Rule" })).toHaveAttribute("maxlength", "500");
  });

  it("without a known repo the evidence is plain text, not a link", () => {
    renderCard(cand(), false, null);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("src/a.ts:3-5")).toBeInTheDocument();
  });

  it("busy disables the buttons", () => {
    renderCard(cand(), true);
    expect(screen.getByRole("button", { name: "Accept" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
  });
});
