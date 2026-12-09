import { describe, it, expect } from "vitest";
import { compactAge, formatDay, formatWhen } from "./format-date";

describe("formatWhen", () => {
  it("formats a valid ISO timestamp in the user's locale", () => {
    const iso = "2026-06-10T12:00:00Z";
    expect(formatWhen(iso)).toBe(new Date(iso).toLocaleString());
  });

  it("returns the input unchanged when it is not a date", () => {
    expect(formatWhen("not a date")).toBe("not a date");
  });
});

describe("formatDay", () => {
  it("gives the local calendar day as YYYY-MM-DD", () => {
    const d = new Date(2026, 4, 30, 23, 30); // local time, late in the day
    expect(formatDay(d.toISOString())).toBe("2026-05-30");
  });

  it("returns the input unchanged when it is not a date", () => {
    expect(formatDay("nope")).toBe("nope");
  });
});

describe("compactAge", () => {
  const now = Date.parse("2026-06-10T12:00:00Z");
  it("buckets into now / minutes / hours / days", () => {
    expect(compactAge("2026-06-10T11:59:50Z", now)).toBe("now");
    expect(compactAge("2026-06-10T11:55:00Z", now)).toBe("5m");
    expect(compactAge("2026-06-10T09:00:00Z", now)).toBe("3h");
    expect(compactAge("2026-06-08T12:00:00Z", now)).toBe("2d");
  });

  it("is null for a missing or invalid timestamp, and never negative", () => {
    expect(compactAge(null, now)).toBeNull();
    expect(compactAge("not a date", now)).toBeNull();
    expect(compactAge("2026-06-10T13:00:00Z", now)).toBe("now");
  });
});
