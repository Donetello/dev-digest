import { describe, it, expect } from "vitest";
import { eventsToLog, lineLabel, severityColor, verdictColor } from "./helpers";
import { SEV_COLOR_FALLBACK, VERDICT_COLOR_FALLBACK, VERDICT_META } from "./constants";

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
