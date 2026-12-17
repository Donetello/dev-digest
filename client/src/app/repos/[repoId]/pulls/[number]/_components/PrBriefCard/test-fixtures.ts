/* test-fixtures.ts — a brief, the state around it and the translator of the real messages; shared by the
   tests of this block. */
import { createTranslator } from "next-intl";
import type { PrBrief, PrBriefState } from "@devdigest/shared";
import brief from "../../../../../../../../messages/en/brief.json";
import type { Translate } from "./brief-texts";

export const messages = { brief };

/** The translator of the block, for pure functions. */
export function translator(): Translate {
  const t = createTranslator({ locale: "en", messages, namespace: "brief" });
  return (key, values) => (t as unknown as Translate)(key, values);
}

export function exampleBrief(over: Partial<PrBrief> = {}): PrBrief {
  return {
    head_sha: "abc123",
    generated_at: "2026-12-15T10:00:00.000Z",
    summary: "Adds a token-bucket rate limiter to the API.",
    risks: [
      {
        kind: "security",
        title: "Auth surface touched",
        explanation: "The middleware now runs before the auth check.",
        severity: "high",
        files: ["src/middleware/ratelimit.ts", "src/api/users.ts"],
      },
      {
        kind: "deps",
        title: "New dependency",
        explanation: "A new package is pulled in.",
        severity: "medium",
        files: ["package.json"],
      },
    ],
    review_focus: [
      { path: "src/config.ts", reason: "live key committed in plaintext", line: 12 },
      { path: "src/api/users.ts", reason: "called by 14 places, changed most", line: null },
    ],
    gaps: [],
    based_on: { intent: true, files: 25, findings: 3 },
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    tokens_in: 4000,
    tokens_out: 310,
    cost_usd: 0.0011,
    ...over,
  };
}

export function exampleState(over: Partial<PrBriefState> = {}): PrBriefState {
  return { generating: false, last_failure: null, outdated_reasons: [], brief: exampleBrief(), ...over };
}
