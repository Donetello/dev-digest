---
name: over-mocking
description: Use when tests use mocks, stubs or spies: flag tests that mock the unit under test, assert only on mock calls, or mock so much that the real logic never runs.
type: rubric
---
# Over-mocking

Flag a test when:

1. **It mocks the thing it tests** — the module/function under test (or its own private helpers) is replaced by a mock, so the assertion checks the mock.
2. **It asserts only interactions** — the only expectations are `toHaveBeenCalled…` on mocks, with no check of the returned value, state or output.
3. **The real logic never runs** — every collaborator is mocked and the mocks return the exact value the assertion expects (a tautology).
4. **It mocks what is cheap to run for real** — pure functions, value objects, in-memory data structures.
5. **The mock diverges from reality** — a mocked response shape that the real dependency cannot return.

Prefer: fakes or in-memory implementations of ports, real pure functions, and assertions on outcomes. Severity: WARNING when the test would stay green if the code under test were deleted or broken; SUGGESTION otherwise. Quote the mock line in the finding.
