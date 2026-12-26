import { describe, expect, it } from "vitest";
import { isValidRange, parsePeriod, periodParams, periodQuery, type Period } from "./period";

const now = new Date(2026, 11, 26, 15, 30);
const query = (p: Period) => Object.fromEntries(new URLSearchParams(periodQuery(p, now)));

describe("period", () => {
  it("covers whole local days: today, today and 29 days before, or the chosen days", () => {
    expect(query({ kind: "1d" })).toEqual({ from: new Date(2026, 11, 26).toISOString() });
    expect(query({ kind: "30d" })).toEqual({ from: new Date(2026, 10, 27).toISOString() });
    expect(query({ kind: "custom", from: "2026-12-01", to: "2026-12-01" })).toEqual({
      from: new Date(2026, 11, 1).toISOString(),
      to: new Date(2026, 11, 2).toISOString(),
    });
  });

  it("asks the same all day long, so two screens opened one after another agree", () => {
    const later = new Date(2026, 11, 26, 23, 59);
    expect(periodQuery({ kind: "30d" }, later)).toBe(periodQuery({ kind: "30d" }, now));
  });

  it("survives a round trip through the address", () => {
    for (const p of [{ kind: "1d" }, { kind: "30d" }, { kind: "custom", from: "2026-12-01", to: "2026-12-10" }] as Period[]) {
      expect(parsePeriod(new URLSearchParams(periodParams(p)))).toEqual(p);
    }
  });

  it("falls back to 30 days for a missing or broken address", () => {
    for (const s of ["", "period=7d", "period=custom", "period=custom&from=2026-12-10&to=2026-12-01", "period=custom&from=2026-02-31&to=2026-03-01", "period=custom&from=0202-12-01&to=2026-12-01"]) {
      expect(parsePeriod(new URLSearchParams(s)), s).toEqual({ kind: "30d" });
    }
    expect(isValidRange("2026-02-28", "2026-03-01")).toBe(true);
  });
});
