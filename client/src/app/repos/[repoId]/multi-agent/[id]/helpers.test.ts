import { describe, it, expect } from "vitest";
import { agentColor, alsoFlaggedBy, columnNote, newReviewHref, resultsHref, sortFindings } from "./helpers";
import { column, finding, location, multiRun } from "./_components/test-fixtures";

describe("alsoFlaggedBy", () => {
  it("names the other agents of the group in column order", () => {
    const run = multiRun(
      [
        column("r1", "Security", { findings: [finding("f1")] }),
        column("r2", "Performance", { findings: [finding("f2")] }),
        column("r3", "General", { findings: [finding("f3"), finding("f4")] }),
      ],
      { locations: [location({ groups: [{ finding_ids: ["f3", "f1", "f2"] }, { finding_ids: ["f4"] }] })] },
    );
    const map = alsoFlaggedBy(run, "Agent");
    expect(map.get("f1")).toEqual(["Performance", "General"]);
    expect(map.get("f3")).toEqual(["Security", "Performance"]);
    expect(map.has("f4")).toBe(false);
  });
});

describe("columnNote", () => {
  const note = (over: Parameters<typeof column>[2]) => columnNote(column("r1", "A", over));
  it("names the text of every column state", () => {
    expect(note({ status: "running", phase: "preparing" })).toBe("column.preparing");
    expect(note({ status: "running", phase: "reviewing" })).toBe("column.reviewing");
    expect(note({ findings: [] })).toBe("column.noFindings");
    expect(note({ findings: null })).toBe("column.deleted");
    expect(note({ status: "failed", error: null })).toBe("column.noError");
    expect(note({ status: "failed", error: "Timed out after 10 minutes" })).toBeNull();
    expect(note({ status: "cancelled" })).toBe("column.stopped");
    expect(note({ findings: [finding("f1")] })).toBeNull();
  });
});

describe("sortFindings", () => {
  it("orders by severity, then file and line", () => {
    const sorted = sortFindings([
      finding("s", { severity: "SUGGESTION", file: "a.ts" }),
      finding("b9", { severity: "CRITICAL", file: "b.ts", start_line: 9 }),
      finding("b2", { severity: "CRITICAL", file: "b.ts", start_line: 2 }),
      finding("a", { severity: "CRITICAL", file: "a.ts", start_line: 50 }),
    ]);
    expect(sorted.map((f) => f.id)).toEqual(["a", "b2", "b9", "s"]);
  });
});

describe("addresses", () => {
  it("cycles the agent colours", () => {
    expect(agentColor(5)).toBe(agentColor(0));
    expect(agentColor(1)).not.toBe(agentColor(0));
  });

  it("writes only the chosen parts of the view", () => {
    expect(resultsHref("repo", "m1", { view: "columns" })).toBe("/repos/repo/multi-agent/m1");
    expect(resultsHref("repo", "m1", { view: "tabs", agent: "r2", trace: "r2" })).toBe(
      "/repos/repo/multi-agent/m1?view=tabs&agent=r2&trace=r2",
    );
  });

  it("AC-74: Configure run gets the PR number and the agents that still exist", () => {
    const run = multiRun([column("r1", "A"), column("r2", "Gone", { agent_id: null }), column("r3", "C")]);
    expect(newReviewHref("repo", run)).toBe("/repos/repo/multi-agent/new?pr=482&agents=agent-r1%2Cagent-r3");
    expect(newReviewHref("repo", multiRun([]))).toBe("/repos/repo/multi-agent/new?pr=482");
    expect(newReviewHref("repo")).toBe("/repos/repo/multi-agent/new");
  });
});
