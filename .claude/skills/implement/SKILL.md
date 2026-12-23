---
name: implement
description: Use when the owner asks to implement, continue or finish an existing Implementation Plan (specs/<feature>/plan.md) in this repository - "/implement <path to plan.md>", "реалізуй план", "продовж план". Not for writing a spec or a plan, and not for a change that has no plan.
argument-hint: "<path to plan.md> [extra instructions]"
---

# Implement a plan

You are the main session: you start agents, run one script, and keep the list of findings. The agents read and write the
code. Everything you read stays in your context to the end, so read only what this file names; the agents' own files are not
needed. `spec-creator`, `implementation-planner`, `test-writer` and `doc-writer` are not part of this command: the owner starts
them separately.

Asking to implement a plan approves it. Extra instructions about *how* to build go into every implementer prompt; ones that
change *what* is built belong in the spec and the plan: stop and say so.

## 1. Start

1. The plan was written in this chat: before anything else tell the owner in one sentence that a new chat is cheaper, because
   every step here reads this chat again, and give the ready command `/implement <path>`. Go on here only if they say so.
2. Of the plan read the header, **Execution**, **Verification** and **Open questions** (`grep -nE '^#{2,3} ' <plan>` gives
   the lines), not the tasks. An open question that blocks a task, or a `spec.md` next to it with `Status: draft`: stop, ask.
3. `git status --short` and `git rev-parse --short HEAD`. Files already changed are not part of this work: name them to every
   agent. If the plan mentions one of them (`grep`), ask the owner first.
4. Steps already ticked: go on from the first unticked task. If that work is committed, use the commit before it as
   `--base <ref>` for the script and as the base for the reviewers.

## 2. Implement

One `implementer` gets one pass of **at most five tasks**. Lanes of one wave in **Execution** start in one message; passes of
one lane, and waves, go one after another, each with a fresh agent. Without an **Execution** table cut the tasks into passes
yourself. A task that is only "End-to-end verification" gets no agent: sections 3 and 4 are that task.

> Plan: `<path>`. Wave `<n>`, lane `<X>`: tasks `<a-b>`. Already done: `<...>`. Not part of this change: `<files or none>`.

`PARTIAL` because tasks are left: a fresh agent with those. A decision is missing: do not start what depends on it, ask the
owner.

## 3. Check

After the last wave, not between waves: `node scripts/run-checks.mjs` from the root, with `--it` if **Verification** asks for it.

- `PASS`: section 4.
- `FAIL`: an `implementer` in fix mode with the printed lines, then the script again. Review only green code. A failure that
  comes from the owner's own changed files is reported, not fixed. Never edit `scripts/known-test-failures.json`.
- `INCOMPLETE`: what could not run goes to the final message as not checked.

## 4. Review

On one code state: start both agents in one message, then the skill.

- `plan-verifier`: plan path, spec path, files that are not part of this change.
- `architecture-reviewer`: the list of changed files without the owner's own ones, plan path.
- `/code-review low <path> <path> ...` with the changed paths: the only one of the three that looks for bugs. Without paths it
  also reads the branch's earlier commits.

Then look in the browser yourself at the criteria with `Verify: demonstration`, and only at those; start the app with
`./scripts/dev.sh` if it is not running. Note what you did and saw: it stands in for the verifier's `Not verifiable`. What does
not work is a finding like any other, and is looked at again after its fix.

## 5. Fix rounds, at most three

Make one list of open findings: ID, location, what is required, what was observed, severity. Drop duplicates.

| Finding | What happens |
|---|---|
| `Not met`, `critical`, `major`, a bug that gives a wrong result | must be fixed |
| `minor` | goes along in round 1; never starts a round by itself |
| `pre-existing`, `Extra` | final message only |
| The plan's design or the requirement is wrong | stop that finding, ask the owner |

While something must be fixed, one round is:

1. A fresh `implementer`: plan path, "Fix mode", the findings, the files that are not part of this change. Two in
   parallel only when they fall into two packages. Never fix in this session: its context is the most expensive one.
2. `node scripts/run-checks.mjs`.
3. A re-review, only by the reviewers that had a finding in this round: a fresh agent of the same type (for the code
   review `general-purpose`, read-only) with "Re-check after fixes", its open findings word for word, the fix report and
   the files the fix changed. Continue the old agent with `SendMessage` only if it answered less than five minutes ago:
   after that its cache is gone, and the first step pays for its whole context again. A bug from the code review needs no
   re-review when the fix report names a test that failed before and passes.
4. Update the list: closed, still open, new. The implementer answered "does not hold": when the reviewer agrees, closed; when
   not, it is **disputed** - off the list, to the owner with both arguments, not sent to an implementer again.

A finding that survived two fixes also goes to the owner. The rounds go on for the rest of the list. What is open after round
three goes to the owner with the reason.

## 6. Finish

If the fixes touched code that `plan-verifier` has not seen since, let it re-check once; what it finds then goes to the
owner, not into another round. Then tell the owner, in their language: what works now; the verifier's conclusion and counts;
findings fixed, by round; disputed and open findings; what was not checked; criteria with `Verify: test` that have no test (`test-writer` can add them); deviations from the plan. They review, run
`/pr-self-review` and commit. Never commit, push, or change a `Status:` line unless asked.
