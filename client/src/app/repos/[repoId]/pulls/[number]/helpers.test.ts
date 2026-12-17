import { describe, it, expect } from "vitest";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";
import {
  briefFileHref,
  readFileTarget,
  eventsToLog,
  findingsByRun,
  latestFindingsPerAgent,
  lineLabel,
  resolveTab,
  scoreColor,
  severityColor,
  verdictColor,
} from "./helpers";
import { SEV_COLOR_FALLBACK, TAB_RUNS, VERDICT_COLOR_FALLBACK, VERDICT_META } from "./constants";

describe("resolveTab", () => {
  it("defaults to overview and accepts the design's 'runs' as an alias of the runs tab", () => {
    expect(resolveTab(null)).toBe("overview");
    expect(resolveTab("findings")).toBe(TAB_RUNS);
    expect(resolveTab("runs")).toBe(TAB_RUNS);
    expect(resolveTab("diff")).toBe("diff");
  });
});

describe("briefFileHref (AC-53)", () => {
  it("names the tab, the encoded path and the line", () => {
    expect(briefFileHref("r1", "12", "src/a b.ts", 61)).toBe("/repos/r1/pulls/12?tab=diff&file=src%2Fa%20b.ts&line=61");
  });
  it("leaves the line out when there is none", () => {
    expect(briefFileHref("r1", "12", "src/a.ts", null)).toBe("/repos/r1/pulls/12?tab=diff&file=src%2Fa.ts");
  });
  it("a path with & or # stays one value", () => {
    const href = briefFileHref("r1", "12", "a&b#c.ts", 2);
    expect(readFileTarget(new URL(href, "http://x").searchParams)).toEqual({ path: "a&b#c.ts", line: 2 });
  });
});

describe("readFileTarget (AC-56)", () => {
  const read = (q: string) => readFileTarget(new URLSearchParams(q));
  it("no file: nothing, also with a line", () => {
    expect(read("tab=diff")).toBeNull();
    expect(read("tab=diff&line=3")).toBeNull();
    expect(read("tab=diff&file=")).toBeNull();
  });
  it("a file with a whole line from 1 up", () => {
    expect(read("file=a.ts&line=61")).toEqual({ path: "a.ts", line: 61 });
    expect(read("file=a.ts")).toEqual({ path: "a.ts", line: null });
  });
  it("a line that is 0, negative, fractional or not a number is ignored, the file stays", () => {
    for (const bad of ["0", "-3", "1.5", "x", "", "1e3", "99999999999999999999"]) {
      expect(read(`file=a.ts&line=${bad}`)).toEqual({ path: "a.ts", line: null });
    }
  });
});

describe("scoreColor", () => {
  it("is ok from 75, warn from 50, crit below", () => {
    expect(scoreColor(75)).toBe("var(--ok)");
    expect(scoreColor(74)).toBe("var(--warn)");
    expect(scoreColor(50)).toBe("var(--warn)");
    expect(scoreColor(49)).toBe("var(--crit)");
  });
});

describe("findingsByRun", () => {
  it("groups the reviews' findings by run id and skips reviews without one", () => {
    const f = (id: string) => ({ id }) as FindingRecord;
    const r = (run_id: string | null, findings: FindingRecord[]) => ({ run_id, findings }) as ReviewRecord;
    const map = findingsByRun([r("run-1", [f("a"), f("b")]), r(null, [f("c")]), r("run-2", [])]);
    expect(map.get("run-1")?.map((x) => x.id)).toEqual(["a", "b"]);
    expect(map.get("run-2")).toEqual([]);
    expect(map.size).toBe(2);
  });
});

describe("severityColor", () => {
  it("gives every contract severity its own colour token", () => {
    expect(severityColor("CRITICAL")).toBe("var(--crit)");
    expect(severityColor("WARNING")).toBe("var(--warn)");
    expect(severityColor("SUGGESTION")).toBe("var(--sugg)");
  });

  it("falls back to the muted colour for an unknown severity", () => {
    expect(severityColor("NOPE")).toBe(SEV_COLOR_FALLBACK);
  });
});

describe("verdictColor", () => {
  it("uses the same colour as the verdict banner for each verdict", () => {
    expect(verdictColor("request_changes")).toBe(VERDICT_META.request_changes.c);
    expect(verdictColor("approve")).toBe(VERDICT_META.approve.c);
    expect(verdictColor("comment")).toBe(VERDICT_META.comment.c);
    expect(verdictColor("comment")).toBe("var(--info)");
  });

  it("falls back to the muted colour without a known verdict", () => {
    expect(verdictColor(null)).toBe(VERDICT_COLOR_FALLBACK);
    expect(verdictColor("something_else")).toBe(VERDICT_COLOR_FALLBACK);
  });
});

describe("lineLabel", () => {
  it("shows one number for a single-line finding and a range otherwise", () => {
    expect(lineLabel({ start_line: 11, end_line: 11 })).toBe("11");
    expect(lineLabel({ start_line: 11, end_line: 15 })).toBe("11-15");
  });
});

describe("eventsToLog", () => {
  it("maps run events to log lines in order", () => {
    expect(
      eventsToLog([
        { t: "00:01", kind: "info", msg: "start" },
        { t: "00:02", kind: "error", msg: "boom" },
      ]),
    ).toEqual([
      { t: "00:01", k: "info", m: "start" },
      { t: "00:02", k: "error", m: "boom" },
    ]);
  });
});

describe("latestFindingsPerAgent", () => {
  const fd = (id: string) => ({ id }) as FindingRecord;
  const rv = (id: string, agent: string | null, findings: FindingRecord[]) =>
    ({ id, agent_id: agent, findings }) as unknown as ReviewRecord;

  it("keeps only each agent's newest review (input is newest-first)", () => {
    const out = latestFindingsPerAgent([
      rv("r3", "a1", [fd("new-a1")]),
      rv("r2", "a2", [fd("a2")]),
      rv("r1", "a1", [fd("old-a1")]),
      rv("r0", null, [fd("no-agent")]),
    ]);
    expect(out.map((f) => f.id)).toEqual(["new-a1", "a2", "no-agent"]);
  });
});
