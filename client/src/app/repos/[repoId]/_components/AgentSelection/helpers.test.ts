import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { defaultSelection, selectionTotals, startErrorOf } from "./helpers";

const agent = (id: string, enabled = true) => ({ id, enabled });
const estimate = (agent_id: string, duration_ms: number | null, cost_usd: number | null) => ({
  agent_id,
  duration_ms,
  cost_usd,
  runs_used: 1,
});

describe("defaultSelection (AC-72)", () => {
  it("checks the enabled agents only", () => {
    expect(defaultSelection([agent("a"), agent("b", false), agent("c"), agent("d")])).toEqual(["a", "c", "d"]);
  });
  it("checks the first 8 of 9", () => {
    const nine = Array.from({ length: 9 }, (_, i) => agent(`a${i}`));
    expect(defaultSelection(nine)).toEqual(nine.slice(0, 8).map((a) => a.id));
  });
});

describe("selectionTotals", () => {
  const estimates = [estimate("a", 8_200, 0.06), estimate("b", 7_400, 0.05), estimate("c", null, null)];

  it("takes the slowest duration and the sum of the costs (AC-11)", () => {
    const both = selectionTotals(["a", "b"], estimates);
    expect(both.durationMs).toBe(8_200);
    expect(both.costUsd).toBeCloseTo(0.11);
    expect(selectionTotals(["b"], estimates)).toEqual({ durationMs: 7_400, costUsd: 0.05, withoutHistory: 0 });
  });

  it("counts the agents without history (AC-12)", () => {
    expect(selectionTotals(["a", "b", "c"], estimates).withoutHistory).toBe(1);
    expect(selectionTotals(["c", "unknown"], estimates)).toEqual({ durationMs: null, costUsd: null, withoutHistory: 2 });
  });

  it("keeps the duration of an agent without a known cost", () => {
    expect(selectionTotals(["d"], [estimate("d", 9_000, null)])).toEqual({
      durationMs: 9_000,
      costUsd: null,
      withoutHistory: 1,
    });
  });
});

describe("startErrorOf", () => {
  it("names each start error", () => {
    expect(startErrorOf(new ApiError("x", 422, "no_diff"))).toEqual({ kind: "no_diff" });
    expect(startErrorOf(new ApiError("x", 409, "c", { id: "m1" }))).toEqual({ kind: "in_progress", runId: "m1" });
    expect(startErrorOf(new ApiError("x", 404))).toEqual({ kind: "gone" });
    expect(startErrorOf(new ApiError("x", 429))).toEqual({ kind: "too_many" });
    expect(startErrorOf(new ApiError("x", 422, "validation_error"))).toEqual({ kind: "other" });
    expect(startErrorOf(new ApiError("x", 409))).toEqual({ kind: "other" });
    expect(startErrorOf(new Error("x"))).toEqual({ kind: "other" });
  });
});
