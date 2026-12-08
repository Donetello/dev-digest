---
name: uncovered-branches
description: Use when a PR adds or changes branching logic: map every branch of the changed code to a test and flag each branch no test executes.
type: rubric
---
# Uncovered branches

For every function the diff adds or changes:

1. List its branches: each `if`/`else`, `switch` case, ternary, early `return`/`throw`, `catch`, `??`/`||` fallback and loop that may run zero times.
2. For each branch, find the test in the diff (or an existing test it names) that drives execution into it.
3. A branch with no such test is a finding:
   - **WARNING** when the branch handles an error, a rejection, an auth/permission check or money/data loss.
   - **SUGGESTION** otherwise.
4. In the finding, name the exact condition (e.g. `discount > total`) and give the input that would reach it.

Do not report a branch as uncovered when a test in the diff clearly exercises it. If the PR changes logic but adds **no** tests at all, report one WARNING for the whole function instead of one per branch.
