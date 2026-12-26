import { describe, expect, it } from "vitest";
import { row } from "@/test/performance-fixtures";
import { donutParts, OTHER, sortAgents, type Sort } from "./helpers";

const names = (agents: ReturnType<typeof row>[], sort: Sort) => sortAgents(agents, sort).map((a) => a.key);

describe("sortAgents", () => {
  const agents = [
    row("five-of-eight", { accepted: 5, dismissed: 3, accept_rate: 0.625, small_sample: true, runs: 1 }),
    row("one-of-one", { accepted: 1, dismissed: 0, accept_rate: 1, small_sample: true, runs: 9 }),
    row("undecided", { accepted: 0, dismissed: 0, accept_rate: null, avg_cost_usd: null }),
    row("low", { accept_rate: 0.4 }),
    row("high", { accept_rate: 0.8 }),
  ];

  it("never ranks a small sample above enough decisions, in either direction", () => {
    expect(names(agents, { key: "accept", desc: true })).toEqual(["high", "low", "five-of-eight", "one-of-one", "undecided"]);
    expect(names(agents, { key: "accept", desc: false })).toEqual(["low", "high", "five-of-eight", "one-of-one", "undecided"]);
  });

  it("sorts by the other columns and keeps unknown values last", () => {
    expect(names(agents, { key: "runs", desc: true })[0]).toBe("one-of-one");
    expect(names(agents, { key: "agent", desc: false })).toEqual(["five-of-eight", "high", "low", "one-of-one", "undecided"]);
    for (const desc of [true, false]) expect(names(agents, { key: "avgCost", desc }).at(-1)).toBe("undecided");
  });
});

describe("donutParts", () => {
  const seg = (key: string, cost_usd: number) => ({ key, label: key, cost_usd, source: "billed" as const });

  it("keeps the color of an agent when the order of the costs changes", () => {
    const color = (segments: ReturnType<typeof seg>[]) =>
      Object.fromEntries(donutParts(segments, ["a", "b"]).map((p) => [p.key, p.color]));
    expect(color([seg("a", 2), seg("b", 1)])).toEqual(color([seg("b", 2), seg("a", 1)]));
  });

  it("folds the cheapest parts of a long list into Other without losing money", () => {
    const segments = Array.from({ length: 11 }, (_, i) => seg(`a${i}`, 11 - i));
    const parts = donutParts(segments, segments.map((x) => x.key));
    expect(parts).toHaveLength(8);
    expect(parts.at(-1)).toMatchObject({ key: OTHER, source: "billed", color: null, cost: 4 + 3 + 2 + 1 });
    expect(new Set(parts.map((p) => p.color)).size).toBe(8);
    expect(parts.reduce((sum, p) => sum + p.cost, 0)).toBe(66);
  });
});
