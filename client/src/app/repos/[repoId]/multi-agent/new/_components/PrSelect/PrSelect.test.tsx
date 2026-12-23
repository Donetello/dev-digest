import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import multiAgent from "../../../../../../../../messages/en/multiAgent.json";
import type { PrMeta } from "@/lib/types";
import { PrSelect } from "./PrSelect";

afterEach(cleanup);

const pr = (number: number, title: string, status = "needs_review") => ({ number, title, status }) as PrMeta;
const PULLS = [pr(12, "Fix typo", "merged"), pr(482, "Add rate limiting"), pr(31, "Drop legacy client", "closed")];

function setup(value: PrMeta | null = null) {
  const onChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ multiAgent }}>
      <PrSelect pulls={PULLS} value={value} onChange={onChange} />
    </NextIntlClientProvider>,
  );
  return { onChange, field: screen.getByRole("combobox", { name: "Pull request" }) };
}
const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

describe("PrSelect", () => {
  it("lists the PRs newest first, with 'merged' and 'closed' as words", () => {
    const { field } = setup();
    fireEvent.click(field);
    expect(field).toHaveAttribute("aria-expanded", "true");
    expect(options()).toEqual(["#482 · Add rate limiting", "#31 · Drop legacy clientclosed", "#12 · Fix typomerged"]);
  });

  it("searches by title and by number", () => {
    const { field } = setup();
    fireEvent.change(field, { target: { value: "LEGACY" } });
    expect(options()).toEqual(["#31 · Drop legacy clientclosed"]);
    fireEvent.change(field, { target: { value: "48" } });
    expect(options()).toEqual(["#482 · Add rate limiting"]);
    fireEvent.change(field, { target: { value: "nothing" } });
    expect(options()).toEqual([]);
    expect(screen.getByText("No pull requests match.")).toBeInTheDocument();
  });

  it("is used with the arrows, Enter and Escape", () => {
    const { field, onChange } = setup(PULLS[1]!);
    expect(field).toHaveValue("#482 · Add rate limiting");
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    expect(field.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1]!.id);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "ArrowDown" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(31);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});
