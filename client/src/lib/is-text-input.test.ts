import { describe, it, expect } from "vitest";
import { isTextInput } from "./is-text-input";

describe("isTextInput", () => {
  it("is true for form fields the user types or picks in", () => {
    expect(isTextInput(document.createElement("input"))).toBe(true);
    expect(isTextInput(document.createElement("textarea"))).toBe(true);
    expect(isTextInput(document.createElement("select"))).toBe(true);
  });

  it("is true for an editable element", () => {
    const el = document.createElement("div");
    Object.defineProperty(el, "isContentEditable", { value: true });
    expect(isTextInput(el)).toBe(true);
  });

  it("is false for other elements and for no target", () => {
    expect(isTextInput(document.createElement("button"))).toBe(false);
    expect(isTextInput(document.body)).toBe(false);
    expect(isTextInput(null)).toBe(false);
  });
});
