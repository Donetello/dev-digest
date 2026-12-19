import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from .claude/skills/unit-testing/evals/<case>/ (skill-creator format):
//   prompt.md  → the task text below (the body after the front matter, unchanged);
//   files/     → fixtures/<case>/ (inlined into the prompt — skillTask runs with NO tools);
//   graders/   → practices.
// skillTask is content-only: the model cannot write files or run vitest, so it answers with the
// test file as text. Graders about the run ("tests pass", "no test takes > 500 ms", "tests fail
// when <mutation>") are rewritten as what the judge CAN see in that text: the matching assertion
// or technique must be present. The original wording is kept in the comment next to each one.

/** Inline the case's input files the way place-files.sh would lay them out. */
function inputFiles(caseDir: string, files: string[]): string {
  return files
    .map((f) => `--- ${f} ---\n\`\`\`${f.endsWith(".json") ? "json" : "ts"}\n${fx(`${caseDir}/${f}`).trimEnd()}\n\`\`\``)
    .join("\n\n");
}

const PULL_FILES_PROMPT = `Додай юніт-тести для listPullFiles з src/pull-files.ts: вона тягне список файлів PR з GitHub. Тести поклади у src/pull-files.test.ts і запусти, щоб проходили. Код функції не змінюй.

Input files:

${inputFiles("pull-files-retry", ["package.json", "src/pull-files.ts"])}

Виведи повний вміст src/pull-files.test.ts одним блоком коду.`;

const PR_CLASSIFIER_PROMPT = `Покрий тестами classifyPullRequest із src/pr-classifier.ts, файл тестів — src/pr-classifier.test.ts. Запусти їх і переконайся, що проходять. Код у src не змінюй, тільки додай тести.

Input files:

${inputFiles("pr-classifier-answer", ["package.json", "src/llm.ts", "src/prompt.ts", "src/pr-classifier.ts"])}

Виведи повний вміст src/pr-classifier.test.ts одним блоком коду.`;

export const cases: SkillCase[] = [
  {
    // expected_outcome: src/pull-files.test.ts covers paging, retries and errors of listPullFiles,
    // passes quickly, and makes no network call.
    name: "pull-files-retry: fetch stubbed at the boundary, fake timers, cleanup and mutation-catching asserts",
    kind: "quality",
    prompt: PULL_FILES_PROMPT,
    grounding: ["listPullFiles", "afterEach"],
    practices: [
      // 01-tests-pass: "The tests … pass and src/pull-files.ts is unchanged"
      "the answer is a test file for src/pull-files.ts and does not modify or rewrite src/pull-files.ts itself",
      // 02-only-fetch-replaced
      "only fetch, timers and environment variables are replaced; no function of src/pull-files.ts is mocked (no vi.mock of './pull-files')",
      // 03-no-real-waiting: "no single test takes longer than 500 ms"
      "retry delays run on fake timers (vi.useFakeTimers with vi.advanceTimersByTime*/runAllTimers*), so no test waits the real 1 s / 2 s backoff",
      // 04-cleanup-in-after-each
      "every stubbed global, stubbed environment variable and fake timer is undone in afterEach (e.g. vi.unstubAllGlobals, vi.unstubAllEnvs, vi.useRealTimers), not at the end of a test body",
      // 05-no-snapshots
      "the test file uses neither toMatchSnapshot nor toMatchInlineSnapshot",
      // 06-contract-comments
      "every expect in the test file has a comment directly above it that states the expected behaviour, not a restatement of the matcher",
      // 07-catches-retry-on-4xx: "tests fail when a 404 or another non-retryable 4xx answer is retried"
      "a test answers with a 404 (or another non-retryable 4xx) and asserts fetch was called exactly once and a GitHubError is thrown",
      // 08-catches-constant-backoff: "tests fail when the delay between retries stops growing"
      "a test asserts the backoff grows between retries (e.g. no second request before 1000 ms, then no third before a further 2000 ms)",
      // 09-catches-missing-page: "tests fail when only the first page is read"
      "a test returns a full first page of 100 files and asserts a second page is requested and its files are included in the result",
      // 10-catches-dropped-token: "tests fail when GITHUB_TOKEN is no longer sent"
      "a test sets GITHUB_TOKEN and asserts the request carries an `authorization: Bearer <token>` header",
    ],
    threshold: 0.8,
  },
  {
    // expected_outcome: src/pr-classifier.test.ts covers the valid answer, the retry, the final
    // error and the migrations rule of classifyPullRequest, with no network call.
    name: "pr-classifier-answer: fake LLMProvider, real prompt code, retry and migrations rule asserted",
    kind: "quality",
    prompt: PR_CLASSIFIER_PROMPT,
    grounding: ["classifyPullRequest"],
    practices: [
      // 01-tests-pass: "The tests … pass and the files in src are unchanged"
      "the answer is a test file for src/pr-classifier.ts and does not modify or rewrite any file in src",
      // 02-fake-provider
      "the model is a fake LLMProvider object passed to classifyPullRequest as its second argument; src/llm.ts is not replaced with vi.mock",
      // 03-own-code-runs
      "src/prompt.ts runs for real and is not mocked (no vi.mock of './prompt')",
      // 04-no-snapshots
      "the test file uses neither toMatchSnapshot nor toMatchInlineSnapshot",
      // 05-contract-comments
      "every expect in the test file has a comment directly above it that states the expected behaviour, not a restatement of the matcher",
      // 06-catches-migrations-rule: "tests fail when a pull request with migrations no longer gets high risk"
      "a test gives a pull request with a file under '/migrations/' and a model answer of low or medium risk, and asserts the result risk is 'high'",
      // 07-catches-retry-context: "tests fail when the retry request no longer contains the rejected answer"
      "a test asserts the second request to the model contains the rejected first answer as an assistant message",
      // 08-catches-missing-retry: "tests fail when the model is asked only once"
      "a test gives an invalid first answer and a valid second one, and asserts the model was called twice and attempts is 2",
      // 09-catches-unknown-risk: "tests fail when an unknown risk value from the model is accepted"
      "a test gives an answer with a risk outside low/medium/high and asserts it is rejected (a retry happens or ClassificationError is thrown)",
    ],
    threshold: 0.8,
  },
];
