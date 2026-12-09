---
name: flaky-tests
description: Use when tests touch time, randomness, network, timers, shared state or ordering: flag sources of non-determinism that can make a test pass or fail without a code change.
type: rubric
---
# Flaky tests

Flag a test that depends on something it does not control:

- **Real time:** `Date.now()`, `new Date()`, timeouts asserted against wall-clock time, "today" in a date. Fix: inject a clock or use fake timers.
- **Sleeps and polling:** `setTimeout`/`sleep(500)` to "wait for" async work. Fix: await the promise/event, or use fake timers.
- **Randomness:** `Math.random`, UUIDs, shuffles without a fixed seed in values the test asserts on.
- **Network and external services:** real HTTP calls, DNS, third-party APIs.
- **Shared state between tests:** module-level variables, a shared database or file not reset per test, tests that only pass in a given order.
- **Unordered results:** asserting the order of results from a `Set`, object keys, parallel promises or a SQL query without `ORDER BY`.
- **Environment:** time zone, locale, OS path separators, line endings, CPU speed.

For each finding, name the non-deterministic source, describe when the test would fail, and propose the deterministic replacement. Severity: WARNING.
