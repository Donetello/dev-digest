import { describe, it, expect } from "vitest";
import { evalRun } from "@/test/eval-fixtures";
import { canCompare, datasetBoundaries, dipBanner, periodSince, resolvePeriod } from "./helpers";

describe("datasetBoundaries (AC-65)", () => {
  it("marks one boundary, labelled by the later point, for dataset versions 3, 3, 5", () => {
    expect(datasetBoundaries([{ dataset_version: 3 }, { dataset_version: 3 }, { dataset_version: 5 }])).toEqual([
      { index: 2, dataset_version: 5 },
    ]);
  });
  it("marks nothing for one dataset version or one point", () => {
    expect(datasetBoundaries([{ dataset_version: 3 }, { dataset_version: 3 }])).toEqual([]);
    expect(datasetBoundaries([{ dataset_version: 3 }])).toEqual([]);
  });
});

describe("dipBanner (AC-66)", () => {
  const previous = evalRun({ recall: 0.78, precision: 0.93, grounding_pass_rate: 0.95, dataset_version: 7 });

  it("names the drop and the rise on one dataset version", () => {
    const banner = dipBanner(evalRun({ recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, dataset_version: 7 }), previous);
    expect(banner).toEqual({ dataset: 7, drops: [{ metric: "precision", points: 2 }], rises: ["recall"] });
  });
  it("lists every drop and rise (the spec example: recall and citation up)", () => {
    const banner = dipBanner(evalRun({ recall: 0.82, precision: 0.91, grounding_pass_rate: 0.96, dataset_version: 7 }), previous);
    expect(banner?.rises).toEqual(["recall", "citation"]);
  });
  it("shows nothing across two dataset versions, without a drop, or with unknown values", () => {
    expect(dipBanner(evalRun({ recall: 0.82, precision: 0.91, dataset_version: 8 }), previous)).toBeNull();
    expect(dipBanner(evalRun({ recall: 0.9, precision: 0.95, grounding_pass_rate: 0.95, dataset_version: 7 }), previous)).toBeNull();
    expect(dipBanner(evalRun({ precision: null, recall: 0.8, dataset_version: 7 }), previous)).toBeNull();
    expect(dipBanner(null, previous)).toBeNull();
  });
});

describe("canCompare (AC-68)", () => {
  it("is true only for exactly two done runs", () => {
    const done = evalRun();
    expect(canCompare([])).toBe(false);
    expect(canCompare([done])).toBe(false);
    expect(canCompare([done, done])).toBe(true);
    expect(canCompare([done, done, done])).toBe(false);
    expect(canCompare([done, evalRun({ status: "running" })])).toBe(false);
  });
});

describe("period", () => {
  it("resolves an unknown value to 30d", () => {
    expect(resolvePeriod("7d")).toBe("7d");
    expect(resolvePeriod("all")).toBe("all");
    expect(resolvePeriod("x")).toBe("30d");
    expect(resolvePeriod(null)).toBe("30d");
  });
  it("computes the start of the period; all time has none", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(periodSince("7d", now)).toBe("2026-12-12T12:00:00.000Z");
    expect(periodSince("30d", now)).toBe("2026-11-19T12:00:00.000Z");
    expect(periodSince("all", now)).toBeNull();
  });
});
