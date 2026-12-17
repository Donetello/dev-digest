/** brief-texts — the notices of ui.md section 3, the source line of section 2, the age. */
import { describe, it, expect } from "vitest";
import { ageText, briefNotices, formatCount, generatedLabel, sourceLine } from "./brief-texts";
import { exampleBrief, exampleState, translator } from "./test-fixtures";

const t = translator();
const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const ids = (state: ReturnType<typeof exampleState>) => briefNotices(state, t, NOW).map((n) => n.id);

describe("sourceLine (AC-52)", () => {
  it("Intent and findings used, usage known", () => {
    expect(sourceLine(exampleBrief(), t)).toBe(
      "Based on Intent, Blast radius, 25 files, 3 findings · deepseek/deepseek-v4-flash · 4,310 tokens · $0.0011",
    );
  });
  it("no Intent", () => {
    expect(sourceLine(exampleBrief({ based_on: { intent: false, files: 25, findings: 3 } }), t)).toMatch(
      /^Based on Blast radius, 25 files, 3 findings · /,
    );
  });
  it("no findings given", () => {
    expect(sourceLine(exampleBrief({ based_on: { intent: true, files: 25, findings: 0 } }), t)).toMatch(
      /^Based on Intent, Blast radius, 25 files, no findings · /,
    );
  });
  it("one file, one finding", () => {
    expect(sourceLine(exampleBrief({ based_on: { intent: true, files: 1, findings: 1 } }), t)).toMatch(
      /, 1 file, 1 finding · /,
    );
  });
  it("no tokens reported", () => {
    expect(sourceLine(exampleBrief({ tokens_in: null, tokens_out: null, cost_usd: null }), t)).toMatch(
      / · tokens unknown · cost unknown$/,
    );
  });
  it("price unknown", () => {
    expect(sourceLine(exampleBrief({ cost_usd: null }), t)).toMatch(/ · 4,310 tokens · cost unknown$/);
  });
  it("a free model", () => {
    expect(sourceLine(exampleBrief({ cost_usd: 0 }), t)).toMatch(/ · 4,310 tokens · \$0\.0000$/);
  });
});

describe("age", () => {
  it("reads 'just now' below a minute and '2h ago' otherwise", () => {
    expect(ageText("2026-12-15T11:59:40.000Z", t, NOW)).toBe("just now");
    expect(generatedLabel("2026-12-15T10:00:00.000Z", t, NOW)).toBe("Generated 2h ago");
    expect(generatedLabel("2026-12-15T11:59:40.000Z", t, NOW)).toBe("Generated just now");
    expect(formatCount(4310)).toBe("4,310");
  });
});

describe("briefNotices (AC-3)", () => {
  const failure = { reason: "model_error", at: "2026-12-15T09:00:00.000Z" } as const;

  it("a failure with a brief and a failure without one read differently", () => {
    expect(briefNotices(exampleState({ last_failure: failure }), t, NOW)[0]?.text).toBe(
      "The last regeneration failed 3h ago: The model request failed. You see the previous brief.",
    );
    expect(briefNotices(exampleState({ last_failure: failure, brief: null }), t, NOW)[0]?.text).toBe(
      "The last generation failed 3h ago: The model request failed.",
    );
  });

  it("a failure below a minute reads 'just now', not 'just now ago'", () => {
    const at = "2026-12-15T11:59:50.000Z";
    expect(briefNotices(exampleState({ last_failure: { reason: "timeout", at } }), t, NOW)[0]?.text).toBe(
      "The last regeneration failed just now: The model did not answer in 90 seconds. You see the previous brief.",
    );
  });

  it("no_key carries the action to Settings; the others have none", () => {
    expect(briefNotices(exampleState({ last_failure: { reason: "no_key", at: failure.at } }), t, NOW)[0]?.action).toBe(
      "settings",
    );
    expect(briefNotices(exampleState({ last_failure: failure }), t, NOW)[0]?.action).toBeUndefined();
  });

  it("every reason has its text", () => {
    const reasons = ["no_key", "no_files", "model_error", "timeout", "invalid_output", "internal"] as const;
    for (const reason of reasons) {
      const text = briefNotices(exampleState({ last_failure: { reason, at: failure.at }, brief: null }), t, NOW)[0]?.text;
      expect(text).toBeTruthy();
      expect(text).not.toContain("notices.reasons");
    }
  });

  it("new commits win over a new intent and a newer review", () => {
    expect(ids(exampleState({ outdated_reasons: ["new_commits", "new_intent", "new_review"] }))).toEqual(["new_commits"]);
    expect(ids(exampleState({ outdated_reasons: ["new_intent", "new_review"] }))).toEqual(["new_intent", "new_review"]);
  });

  it("each gap has its text", () => {
    const texts = Object.fromEntries(
      briefNotices(
        exampleState({
          brief: exampleBrief({
            gaps: [
              { kind: "findings_outdated", outdated: 2, total: 3 },
              { kind: "files_cut", given: 40, total: 4310 },
              { kind: "files_not_refreshed" },
              { kind: "blast_incomplete" },
              { kind: "no_intent" },
            ],
          }),
        }),
        t,
        NOW,
      ).map((n) => [n.id, n.text]),
    );
    expect(texts.no_intent).toBe("The intent of this PR was not available, so the brief was made without it.");
    expect(texts.blast_incomplete).toBe(
      "The blast radius was incomplete when the brief was made. Some callers may be missing.",
    );
    expect(texts.files_not_refreshed).toBe("GitHub could not be reached. The brief uses the files stored earlier.");
    expect(texts.files_cut).toBe("Based on 40 of 4,310 files. The rest was not considered.");
    expect(texts.findings_outdated).toMatch(/^2 of 3 findings may be outdated: /);
  });

  it("the one-finding form of findings_outdated", () => {
    const state = exampleState({ brief: exampleBrief({ gaps: [{ kind: "findings_outdated", outdated: 1, total: 1 }] }) });
    expect(briefNotices(state, t, NOW)[0]?.text).toMatch(/^The finding used here may be outdated: /);
  });

  it("several at once come in the order of the table", () => {
    const state = exampleState({
      last_failure: failure,
      outdated_reasons: ["new_commits"],
      brief: exampleBrief({
        gaps: [{ kind: "findings_outdated", outdated: 1, total: 2 }, { kind: "no_intent" }, { kind: "files_not_refreshed" }],
      }),
    });
    expect(ids(state)).toEqual(["failure", "new_commits", "no_intent", "files_not_refreshed", "findings_outdated"]);
  });

  it("gaps describe the brief: none without one", () => {
    expect(ids(exampleState({ brief: null }))).toEqual([]);
  });
});
