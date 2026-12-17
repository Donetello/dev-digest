/* tour-texts — AC-5 (every notice of ui.md section 3, several at once), AC-47 (the five usage lines), EC-22. */
import { describe, it, expect } from "vitest";
import type { OnboardingGeneration } from "@devdigest/shared";
import { formatCount, sourceLine, tourNotices, usageLine } from "./tour-texts";
import { exampleTour, skeletonTour, tourState, translator } from "./test-fixtures";

const t = translator();
const NOW = Date.parse("2026-12-14T12:30:00.000Z");
const gen = (over: Partial<OnboardingGeneration>): OnboardingGeneration => ({
  at: "2026-12-14T09:30:00.000Z",
  model_requests: 1,
  tokens_in: 4000,
  tokens_out: 310,
  cost_usd: 0.0013,
  ...over,
});

describe("formatCount", () => {
  it("has thousands separators whatever the browser language", () => {
    expect(formatCount(12450)).toBe("12,450");
    expect(formatCount(7)).toBe("7");
  });
});

describe("usageLine (AC-47)", () => {
  it("one request, tokens and cost known", () => {
    expect(usageLine(gen({}), t)).toBe("Last generation: 1 model call · 4,310 tokens · $0.0013");
  });
  it("one request, price unknown (EC-22: never $0)", () => {
    expect(usageLine(gen({ cost_usd: null }), t)).toBe("Last generation: 1 model call · 4,310 tokens · cost unknown");
  });
  it("one request, no usage reported", () => {
    expect(usageLine(gen({ tokens_in: null, tokens_out: null, cost_usd: null }), t)).toBe(
      "Last generation: 1 model call · tokens unknown · cost unknown",
    );
  });
  it("one request to a free model", () => {
    expect(usageLine(gen({ cost_usd: 0 }), t)).toBe("Last generation: 1 model call · 4,310 tokens · $0.0000");
  });
  it("no request", () => {
    expect(usageLine(gen({ model_requests: 0, tokens_in: null, tokens_out: null, cost_usd: null }), t)).toBe(
      "Last generation: no model call",
    );
  });
});

describe("sourceLine", () => {
  it("names the index when the import graph was used, else the files of the tree", () => {
    expect(sourceLine(exampleTour(), t, NOW)).toBe("Generated from index of 5,000 files · last refreshed 3h ago");
    expect(sourceLine(exampleTour({ basis: "file_names", tree_files: 321 }), t, NOW)).toBe(
      "Generated from 321 files · last refreshed 3h ago",
    );
    expect(sourceLine(exampleTour({ generated_at: "2026-12-14T12:29:40.000Z" }), t, NOW)).toContain("last refreshed just now");
  });
});

describe("tourNotices (AC-5)", () => {
  const ids = (s: ReturnType<typeof tourState>) => tourNotices(s, t, NOW).map((n) => n.id);

  it("a complete tour with a full index has no notice", () => {
    expect(tourNotices(tourState({ tour: exampleTour({ files_indexed: 12450 }) }), t, NOW)).toEqual([]);
  });

  it("failure of a regeneration, with a tour", () => {
    const [n] = tourNotices(
      tourState({ tour: exampleTour({ files_indexed: 12450 }), last_failure: { reason: "timeout", at: "2026-12-14T10:30:00.000Z" } }),
      t,
      NOW,
    );
    expect(n?.text).toBe("The last regeneration failed 2h ago: The model did not answer in 90 seconds. You see the previous tour.");
    expect(n?.action).toBeUndefined();
  });

  it("failure of a regeneration, every reason text of section 3, with the tour kept (EC-14)", () => {
    const text = (reason: NonNullable<ReturnType<typeof tourState>["last_failure"]>["reason"]) =>
      tourNotices(
        tourState({ tour: exampleTour({ files_indexed: 12450 }), last_failure: { reason, at: "2026-12-14T12:25:00.000Z" } }),
        t,
        NOW,
      )[0]?.text;
    expect(text("no_index")).toBe(
      "The last regeneration failed 5m ago: The code index is not ready, so the model was not called. Resync the index, then regenerate. You see the previous tour.",
    );
    expect(text("no_key")).toBe("The last regeneration failed 5m ago: There is no API key for the chosen model. You see the previous tour.");
    expect(text("model_error")).toBe("The last regeneration failed 5m ago: The model request failed. You see the previous tour.");
    expect(text("invalid_output")).toBe(
      "The last regeneration failed 5m ago: The model gave an answer that could not be used. You see the previous tour.",
    );
    expect(text("internal")).toBe("The last regeneration failed 5m ago: DevDigest could not collect the facts. You see the previous tour.");
  });

  it("the age is written as 5m, 2h, 3d", () => {
    const at = (iso: string) =>
      tourNotices(tourState({ tour: null, last_failure: { reason: "internal", at: iso } }), t, NOW)[0]?.text;
    expect(at("2026-12-11T12:30:00.000Z")).toContain("failed 3d ago:");
    expect(at("2026-12-14T10:30:00.000Z")).toContain("failed 2h ago:");
    expect(at("2026-12-14T12:25:00.000Z")).toContain("failed 5m ago:");
  });

  it("failure of a generation, no tour (reason internal)", () => {
    const [n] = tourNotices(
      tourState({ tour: null, last_failure: { reason: "internal", at: "2026-12-14T12:29:50.000Z" } }),
      t,
      NOW,
    );
    expect(n?.text).toBe("The last generation failed just now: DevDigest could not collect the facts.");
  });

  it("skeleton: a badge, the reason text and the action by reason", () => {
    const row = (reason: Parameters<typeof skeletonTour>[0]) =>
      tourNotices(tourState({ tour: skeletonTour(reason, { files_indexed: 12450 }) }), t, NOW)[0];
    expect(row("no_index")).toMatchObject({
      badge: "Facts only",
      action: "resync",
      text: "This tour has no explanations: The code index is not ready, so the model was not called. Resync the index, then regenerate.",
    });
    expect(row("no_key")).toMatchObject({ action: "settings", text: "This tour has no explanations: There is no API key for the chosen model." });
    expect(row("model_error")?.text).toBe("This tour has no explanations: The model request failed.");
    expect(row("timeout")?.text).toBe("This tour has no explanations: The model did not answer in 90 seconds.");
    expect(row("invalid_output")?.text).toBe("This tour has no explanations: The model gave an answer that could not be used.");
    for (const r of ["model_error", "timeout", "invalid_output"] as const) expect(row(r)?.action).toBeUndefined();
  });

  it("outdated, coverage and the file-name basis, with and without a language", () => {
    const only = (s: ReturnType<typeof tourState>) => tourNotices(s, t, NOW).map((n) => n.text);
    expect(only(tourState({ outdated: true, tour: exampleTour({ files_indexed: 12450 }) }))).toEqual([
      "The code changed since this tour was generated. Regenerate to update it.",
    ]);
    expect(only(tourState())).toEqual([
      "Based on 5,000 of 12,450 files. The critical paths, the reading path and the diagram may miss the rest.",
    ]);
    const names = exampleTour({ basis: "file_names", main_language: "Go" });
    expect(only(tourState({ tour: names }))).toEqual([
      "The import graph is not available for Go. Critical paths and the reading path follow file names, not imports.",
    ]);
    expect(only(tourState({ tour: { ...names, main_language: null } }))).toEqual([
      "The import graph is not available for this repository. Critical paths and the reading path follow file names, not imports.",
    ]);
  });

  it("no coverage notice for file names, none when everything is indexed", () => {
    expect(ids(tourState({ tour: exampleTour({ basis: "file_names" }) }))).toEqual(["basis"]);
  });

  it("several notices at once, in the order of the table", () => {
    const state = tourState({
      outdated: true,
      last_failure: { reason: "model_error", at: "2026-12-14T10:30:00.000Z" },
      tour: skeletonTour("no_index"),
    });
    expect(ids(state)).toEqual(["failure", "skeleton", "outdated", "coverage"]);
  });
});
