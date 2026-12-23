import { describe, it, expect } from "vitest";
import { eventsToLog, lineLabel, severityColor, SEV_COLOR_FALLBACK } from "./finding-format";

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
