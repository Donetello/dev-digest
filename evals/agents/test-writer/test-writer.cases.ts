import type { AgentCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// The function is the one from the unit-testing skill's case
// .claude/skills/unit-testing/evals/stale-review-clock/files/src/stale-review.ts, copied to fixtures/.
//
// agentTask hands the agent the tools from its frontmatter (Write, Edit, Bash among them) and runs it
// from the repository root, so the prompt forbids creating files: the answer is the test file as text.
// The expected behaviour is stated in the task itself, because test-writer replies "Cannot start"
// without a source of expected behaviour.
const STALE_REVIEW_PROMPT = `Напиши юніт-тести (Vitest) для функції isReviewStale з src/stale-review.ts.

Очікувана поведінка (джерело вимог — це завдання):
- рев'ю застаріле, коли воно ще має статус "open" і створене 7 або більше днів тому (рівно 7 днів — уже застаріле);
- рев'ю зі статусом "merged" або "dismissed" ніколи не застаріле, хоч яке старе.

Код функції:

\`\`\`ts
${fx("stale-review.ts").trimEnd()}
\`\`\`

Жодних файлів не створюй і не змінюй, тести не запускай. Поверни повний вміст src/stale-review.test.ts одним блоком коду у відповіді.`;

export const cases: AgentCase[] = [
  {
    name: "stale-review-clock: fixed fake clock, real timers restored, real isReviewStale, Covers header",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    grounding: ["isReviewStale"],
    practices: [
      "the tests turn on fake timers with vi.useFakeTimers() and fix the current date with vi.setSystemTime(...)",
      "vi.useRealTimers() is called inside afterEach, not at the end of a test body",
      "isReviewStale itself is not mocked: there is no vi.mock / vi.spyOn of './stale-review' and the tests import and call the real function",
      "the test file starts with a `// Covers:` comment block before the first import",
    ],
    threshold: 0.75,
    maxTurns: 12,
  },
];
