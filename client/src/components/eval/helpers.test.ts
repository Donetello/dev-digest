import { describe, it, expect } from "vitest";
import type { EvalRun } from "@devdigest/shared";
import { deltaPt, estimateCost, formatPct, formatRunTime, formatUsd, latestDoneFull, previousDoneFull } from "./helpers";

function run(over: Partial<EvalRun>): EvalRun {
  return {
    id: "r",
    owner_kind: "agent",
    owner_id: "a1",
    owner_name: "Security Reviewer",
    scope: "full",
    case_id: null,
    status: "done",
    error: null,
    started_at: "2026-05-29T09:14:00Z",
    finished_at: "2026-05-29T09:20:00Z",
    trials: 2,
    agent_version: 7,
    provider: "openai",
    model: "gpt-4.1",
    strategy: "single-pass",
    dataset_version: 7,
    case_trials_total: 8,
    case_trials_completed: 8,
    recall: 0.82,
    precision: 0.91,
    grounding_pass_rate: 0.95,
    invalid_citations: 0,
    unlabelled: 0,
    cases_total: 4,
    cases_passed: 3,
    cases_error: 0,
    cost_usd: 0.24,
    duration_ms: 1000,
    ...over,
  };
}

describe("formatPct / deltaPt (AC-59)", () => {
  it("shows whole percents and the difference in points", () => {
    expect(formatPct(0.82)).toBe("82%");
    expect(deltaPt(0.78, 0.82)).toBe(4);
    expect(deltaPt(0.93, 0.91)).toBe(-2);
  });

  it("an unknown value is a dash, never 0", () => {
    expect(formatPct(null)).toBe("—");
    expect(formatPct(undefined)).toBe("—");
    expect(formatPct(0)).toBe("0%");
    expect(deltaPt(null, 0.82)).toBeNull();
    expect(deltaPt(0.78, null)).toBeNull();
  });
});

describe("latestDoneFull / previousDoneFull", () => {
  it("picks done full runs by start time and ignores the rest", () => {
    const runs = [
      run({ id: "running", status: "running", started_at: "2026-06-03T00:00:00Z" }),
      run({ id: "single", scope: "single_case", started_at: "2026-06-02T00:00:00Z" }),
      run({ id: "old", started_at: "2026-05-01T00:00:00Z" }),
      run({ id: "new", started_at: "2026-05-20T00:00:00Z" }),
      run({ id: "failed", status: "failed", started_at: "2026-05-25T00:00:00Z" }),
    ];
    expect(latestDoneFull(runs)?.id).toBe("new");
    expect(previousDoneFull(runs)?.id).toBe("old");
    expect(previousDoneFull([runs[3]!])).toBeNull();
    expect(latestDoneFull([])).toBeNull();
  });
});

describe("estimateCost (AC-93, AC-94)", () => {
  it("scales the cost per case trial by cases x trials", () => {
    const est = estimateCost({ lastDone: run({}), agentModel: "gpt-4.1", cases: 10, trials: 2 });
    expect(est.kind).toBe("value");
    if (est.kind === "value") expect(est.usd).toBeCloseTo(0.6, 10);
    expect(formatUsd(0.6)).toBe("$0.60");
  });

  it("has no basis without a run or with an unknown cost", () => {
    expect(estimateCost({ lastDone: null, agentModel: "gpt-4.1", cases: 10, trials: 1 })).toEqual({ kind: "none" });
    expect(estimateCost({ lastDone: run({ cost_usd: null }), agentModel: "gpt-4.1", cases: 10, trials: 1 })).toEqual({
      kind: "none",
    });
  });

  it("says the model changed when the last run used another one", () => {
    expect(estimateCost({ lastDone: run({ model: "gpt-4o" }), agentModel: "gpt-4.1", cases: 10, trials: 1 })).toEqual({
      kind: "model_changed",
    });
  });

  it("formats an unknown cost as a dash", () => {
    expect(formatUsd(null)).toBe("—");
  });
});

describe("formatRunTime", () => {
  it("formats the start time as date and minutes", () => {
    expect(formatRunTime("2026-05-29T09:14:00Z")).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(formatRunTime("nope")).toBe("nope");
  });
});
