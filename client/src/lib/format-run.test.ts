import { describe, it, expect } from "vitest";
import { formatRunCost, formatRunDuration, formatWholeSeconds } from "./format-run";

describe("formatRunDuration", () => {
  it("shows one decimal below 60 s and minutes from 60 s", () => {
    expect(formatRunDuration(8_200)).toBe("8.2s");
    expect(formatRunDuration(59_940)).toBe("59.9s");
    expect(formatRunDuration(59_950)).toBe("1m 00s");
    expect(formatRunDuration(60_000)).toBe("1m 00s");
    expect(formatRunDuration(125_000)).toBe("2m 05s");
  });
  it("shows 0 as a value and null as unknown", () => {
    expect(formatRunDuration(0)).toBe("0.0s");
    expect(formatRunDuration(null)).toBe("—");
  });
});

describe("formatWholeSeconds", () => {
  it("rounds to whole seconds", () => {
    expect(formatWholeSeconds(6_400)).toBe("6s");
    expect(formatWholeSeconds(0)).toBe("0s");
    expect(formatWholeSeconds(59_950)).toBe("1m 00s");
    expect(formatWholeSeconds(null)).toBe("—");
  });
});

describe("formatRunCost", () => {
  it("has four decimals below $1 and two from $1", () => {
    expect(formatRunCost(0.06)).toBe("$0.0600");
    expect(formatRunCost(1.25)).toBe("$1.25");
    expect(formatRunCost(0)).toBe("$0.0000");
    expect(formatRunCost(null)).toBe("—");
  });
});
