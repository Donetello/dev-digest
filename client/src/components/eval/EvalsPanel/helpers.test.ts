import { describe, it, expect } from "vitest";
import { caseTag, latestFullRun, passingCount, runningFullRun, singleCaseHost } from "./helpers";
import { evalCase, evalRun } from "@/test/eval-fixtures";

describe("EvalsPanel helpers", () => {
  it("finds the latest full run of any status and the running one", () => {
    const runs = [
      evalRun({ id: "old", started_at: "2026-05-01T00:00:00Z" }),
      evalRun({ id: "cancelled", status: "cancelled", started_at: "2026-05-10T00:00:00Z" }),
      evalRun({ id: "single", scope: "single_case", status: "running", started_at: "2026-05-11T00:00:00Z" }),
    ];
    expect(latestFullRun(runs)?.id).toBe("cancelled");
    expect(runningFullRun(runs)).toBeNull();
    expect(runningFullRun([...runs, evalRun({ id: "run", status: "running" })])?.id).toBe("run");
    expect(latestFullRun([])).toBeNull();
  });

  it("counts passing cases and builds the tag of the first expectation", () => {
    const passed = evalCase({ last_result: { ...evalCase().last_result, status: "passed" } });
    expect(passingCount([passed, evalCase()])).toBe(1);
    expect(caseTag(evalCase())).toBe("CRITICAL · security");
    expect(caseTag(evalCase({ expectations: [] }))).toBeNull();
  });

  it("AC-95 / AC-96: the host is the latest full run's while that agent exists", () => {
    const runs = [evalRun({ owner_kind: "skill", host_agent_id: "11111111-1111-4111-8111-aaaaaaaaaaaa", status: "failed" })];
    expect(singleCaseHost(runs, ["11111111-1111-4111-8111-aaaaaaaaaaaa"])).toBe("11111111-1111-4111-8111-aaaaaaaaaaaa");
    expect(singleCaseHost(runs, ["other"])).toBeNull();
    expect(singleCaseHost([], ["other"])).toBeNull();
  });
});
