---
name: unit-testing
description: "Rules for plain unit tests (*.test.ts) in this repository: a fixed clock, cleanup after each test, mocks only at the I/O boundary, a fake LLM provider, no snapshots of dynamic output, and a comment with the expected behaviour before every assertion. Use whenever you write, change, fix or review a *.test.ts file in client, server, reviewer-core, mcp or evals, even when the request only says \"cover this function with tests\", \"add a test\" or \"why is this test flaky\". Not for integration tests (*.it.test.ts), component tests (*.test.tsx) or browser flows in e2e."
---

# Unit testing

Rules for plain `*.test.ts` files run by Vitest. A unit test has to give the same result on any machine, at any hour
and in any order, and a reader has to see from the test alone what the code promises.

Out of scope: `*.it.test.ts` (real Postgres), `*.test.tsx` (components, see `react-testing-library`) and `e2e/`.

## 1. Fix the clock

When the code under test reads the time or waits, the test decides what time it is. A test built on the real
`Date.now()` or `new Date()` passes today and fails at midnight, in another time zone or on a slow CI machine.

- If the unit accepts a clock (`now: () => number`), pass a fixed one. No fake timers needed.
- Otherwise use `vi.useFakeTimers()` and `vi.setSystemTime(...)` with a literal UTC date.
- Move through timeouts, retries and polling with `await vi.advanceTimersByTimeAsync(ms)`, never with a real `sleep`.
- Write dates in inputs and expectations as literals too, not as `Date.now() - 60_000`.

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});
```

## 2. Clean up after each test

The Vitest configs here reset nothing automatically, so whatever a test leaves behind changes the next one. Undo it in
`afterEach`, not on the last line of the test: a failed assertion never reaches the last line.

| The test used | `afterEach` |
|---|---|
| `vi.useFakeTimers()` | `vi.useRealTimers()` |
| `vi.spyOn(...)` | `vi.restoreAllMocks()` |
| `vi.stubGlobal(...)` | `vi.unstubAllGlobals()` |
| `vi.stubEnv(...)` | `vi.unstubAllEnvs()` |
| an app, a server, a temporary folder | close it or delete it |

Undo only what the file turned on. A test of a pure function needs no `afterEach`.

## 3. Replace only the I/O boundary

Replace what leaves the process: network, database, file system, git, GitHub, the LLM. Everything inside it runs for
real: the unit under test, its helpers, its Zod schemas. A test that mocks the module it tests, or a pure helper next
to it, checks the mock and stays green when the code breaks.

- Pass the fake through the constructor, a parameter or `buildApp({ overrides })`. Reach for `vi.mock` only when the
  boundary cannot be injected.
- Use the existing fakes first: `server/src/adapters/mocks.ts` (GitHub, git, secrets and others) and
  `mcp/test/helpers/fake-api.ts` (a fake `fetch`).

## 4. Call the LLM through a fake provider

A real model costs money, needs a key and answers differently each time. Code that talks to a model takes an
`LLMProvider`, so give it a fake one. Do not mock the OpenAI or Anthropic SDK module: that ties the test to how the
adapter is written.

- The ready fake is `MockLLMProvider` from `server/src/adapters/mocks.ts`; `reviewer-core` tests import it too.
  `structured` or `structuredBySchema` sets the answer and `calls` records the requests.
- For an error, a delay or a different answer per call, write a small object in the test that implements `LLMProvider`.
- Assert what our code did with the answer (a finding dropped, a verdict changed, a retry made), not that the fake
  returned the text you gave it.
- When our code sends something back to the model (a retry with the rejected answer, a correction, a tool result),
  assert that request too, not only the number of calls: for example, `llm.calls[1].messages` holds the rejected first
  answer as an `assistant` message. A count alone stays green when the retry stops carrying the context. A
  hand-written fake records its requests in an array for the same reason.

```ts
const llm = new MockLLMProvider('openai', {
  structured: { verdict: 'approve', summary: 's', score: 90, findings: [criticalFinding] },
});
const outcome = await reviewPullRequest({ systemPrompt: 's', model: 'm', diff, llm });

// A review with a grounded CRITICAL finding cannot be approved, whatever the model says.
expect(outcome.review.verdict).toBe('request_changes');
```

## 5. No snapshots of dynamic output

Do not use `toMatchSnapshot()` or `toMatchInlineSnapshot()` on output that holds timestamps, generated ids, durations,
absolute paths or model text. Such a snapshot breaks with no change in behaviour, people learn to run `-u`, and then it
approves real regressions as well.

Assert the fields that carry the behaviour, and match a dynamic field by its shape:

```ts
// The stored run keeps its status and gets an id.
expect(run).toMatchObject({ status: 'done', id: expect.any(String) });
```

## 6. State the expected behaviour before every assertion

Put a comment directly above each `expect` that says what the code must do, in terms of the behaviour and not of the
matcher. When the test fails, the reader then knows whether the code or the test is wrong. It also exposes an assertion
that has no reason to exist: if you cannot write the sentence, drop the assertion.

```ts
// Bad: repeats the code.
// expect the length to be 0
expect(findings).toHaveLength(0);

// Good: states the promise.
// A finding that points outside the diff is dropped.
expect(findings).toHaveLength(0);
```

The comment belongs to one `expect`, not to a group. A failure report points at a single line, and the sentence right
above that line is what tells the reader which promise broke. A comment two lines higher, written for a different
`expect`, does not. Two places where a comment usually goes missing:

```ts
// Several expects in a row: one sentence each, saying which part of the promise this one covers.
// A valid first answer is used as is.
expect(result).toEqual({ risk: 'low', areas: [], attempts: 1 });
// The model is asked only once.
expect(llm.calls).toHaveLength(1);

// A deferred assertion, created before the timers advance and awaited later: the comment goes above the
// statement that calls `expect`, not above the later `await`.
// Once the retries run out, the last status is reported as a GitHubError.
const rejected = expect(promise).rejects.toMatchObject({ status: 503 });
await vi.runAllTimersAsync();
await rejected;
```

The example checks only the final error. Running all timers at once cannot tell one backoff from another, so a test
that promises a growing delay has to advance the clock step by step and assert the attempt count at each boundary.

Before you finish, run `node <this skill's folder>/scripts/check-expect-comments.mjs <test files>`. It lists every
`expect` statement that has no comment directly above it, so you can add the missing sentences.
