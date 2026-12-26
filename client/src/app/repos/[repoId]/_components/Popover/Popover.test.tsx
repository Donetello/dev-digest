import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Popover } from "./Popover";

afterEach(cleanup);

function setup(onOpenChange = vi.fn()) {
  render(
    <>
      <Popover label="Menu" onOpenChange={onOpenChange} trigger={(p) => <button {...p}>Open</button>}>
        {(close) => <button onClick={close}>Inside</button>}
      </Popover>
      <p>outside</p>
    </>,
  );
  const trigger = screen.getByRole("button", { name: "Open" });
  return { trigger, onOpenChange };
}

describe("Popover", () => {
  it("states that it is open and moves the focus inside", () => {
    const { trigger, onOpenChange } = setup();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
  });

  it("closes on Escape and returns the focus to the trigger", () => {
    const { trigger, onOpenChange } = setup();
    fireEvent.click(trigger);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("closes on a press outside, not on a press inside, and returns the focus", async () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole("button", { name: "Inside" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("closes from its content", () => {
    const { trigger } = setup();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Inside" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
