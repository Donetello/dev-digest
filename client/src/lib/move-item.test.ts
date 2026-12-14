import { describe, it, expect } from "vitest";
import { moveItem } from "./move-item";

describe("moveItem", () => {
  it("moves an item and does not touch the input", () => {
    const list = ["a", "b", "c"];
    expect(moveItem(list, 0, 2)).toEqual(["b", "c", "a"]);
    expect(list).toEqual(["a", "b", "c"]);
  });
  it("clamps the target and ignores a bad source", () => {
    expect(moveItem(["a", "b"], 1, -5)).toEqual(["b", "a"]);
    expect(moveItem(["a", "b"], 0, 9)).toEqual(["b", "a"]);
    expect(moveItem(["a", "b"], 7, 0)).toEqual(["a", "b"]);
  });
});
