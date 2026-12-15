---
name: pr-self-review
description: Use when the user wants their local changes reviewed before opening or merging a GitHub pull request - "self review", "review my branch before the PR", "is this ready for a PR", or when the pr-review-gate hook blocked `gh pr create` / `gh pr merge`. Manual only.
disable-model-invocation: true
argument-hint: "[--base <ref>]"
metadata:
  version: "1.1.0"
  updated: "2026-12-15"
---

# PR Self Review

Reviews every local change against the base branch with the project's own review skills - frontend skills on frontend
files, backend skills on backend files - and returns one verdict. **One confirmed critical finding on a changed line =
`BLOCKED`: the PR must not be opened or merged.**

## Hard rules

- **Read-only.** This skill never edits, creates, deletes, formats, stages, commits or stashes anything in the working
  tree, and never fixes what it finds - not even an obvious one-liner. Fixing is a separate request from the user,
  after the report. The only writes are the scripts' own state files under `<git-dir>/pr-self-review/`.
- **The scripts decide, not you.** Which skill sees which file comes from `route.mjs`; the verdict comes from
  `verdict.mjs`. Do not add or drop skills by judgement, and do not restate a verdict the script did not print.
- **No waiving.** You cannot downgrade, skip or "accept" a critical finding to get to `PASS`. Only the verification
  pass (step 4) can clear one, and only by refuting it with evidence.

Run every command from the repository root. Arguments: `$ARGUMENTS` (optional `--base <ref>`, default `origin/main`).

## Procedure

### 1. Collect the changes

```
node .claude/skills/pr-self-review/scripts/collect-diff.mjs $ARGUMENTS
```

Covers branch commits + staged + unstaged + untracked files. If it prints `"empty": true`, report
`PASS - no changes against <base>` and stop.

### 2. Route files to skills

```
node .claude/skills/pr-self-review/scripts/route.mjs
```

Prints the batches (`<skill>#<n>`), do-not-touch violations, uncovered code files and unmapped skills. If
`askUserBeforeLaunch` is true, tell the user how many reviewer agents the run needs and `estimatedTokens`, and wait for a
go-ahead before step 3. If there are no batches, skip to step 5 with `"reviewed": []`.

### 3. Review - one subagent per batch, in parallel

Dispatch one `pr-reviewer` subagent per batch (all in one message, in waves of at most 8). If that agent type is not
available, stop and ask the user to restart the session; do not use another type. Do not pass a model: the agent takes
the model of this session, and a cheaper one missed known findings. Give each the brief from
[references/reviewer-brief.md](references/reviewer-brief.md) with its batch id filled in - nothing else; the agent
pulls its own file list with `route.mjs --brief`. Reviewers get the path to the skill's `SKILL.md`, never a skill
name to invoke.

Each reviewer returns JSON findings. A reviewer that returns prose, or findings without `file` + `rule`, did not
finish: send the same brief again. Do not review a batch yourself to save time, and do not count it as reviewed.

### 4. Verify every critical

A critical finding blocks the user's PR, so each one gets an independent second look before it counts. For the
critical findings (group up to 5 per agent), dispatch fresh general-purpose subagents (model of this session) with the
verifier brief from [references/reviewer-brief.md](references/reviewer-brief.md). Set `verified: true` on confirmed findings and
`verified: false` on refuted ones. Severity rubric: [references/severity.md](references/severity.md).

### 5. Verdict

Pipe the consolidated result to the script (stdin):

```
node .claude/skills/pr-self-review/scripts/verdict.mjs <<'JSON'
{ "reviewed": ["react-best-practices#1", "security#1"],
  "findings": [ { "skill": "security", "rule": "A03 Injection", "file": "server/src/modules/pulls/routes.ts",
                  "line": 88, "severity": "critical", "verified": true,
                  "evidence": "request.query.q concatenated into sql.raw()", "fix": "use a bound parameter" } ] }
JSON
```

| Script says | Meaning | What you do |
|---|---|---|
| `PASS` | no confirmed critical on changed lines | report; the gate hook now lets `gh pr create` through |
| `BLOCKED` | at least one confirmed critical | report; say plainly the PR must not be opened or merged |
| `INCOMPLETE` | a planned batch was not reviewed | review the listed batches, run `verdict.mjs` again |
| `STALE` | files changed while reviewing | start over from step 1 |
| exit 1 | input rejected (missing fields, unverified critical, file not in diff) | fix the input, not the finding |

The script downgrades by itself: a critical on a line that this diff did not add (pre-existing code) and a critical
with `verified: false` become `major`. Do-not-touch violations are added by the script; do not pass them in.

### 6. Report

In the user's language, in this order:

1. **Verdict** - `PASS` or `BLOCKED`, base branch, files reviewed, counts by severity.
2. **Critical** - each as `file:line`, skill and rule, evidence, how to fix. For `BLOCKED` add: "PR відкривати й
   мержити не можна, доки ці знахідки не виправлено і рев'ю не пройдено повторно."
3. **Major / minor** - grouped by file, one line each.
4. **Coverage** - skill -> number of files; uncovered code files; unmapped or missing skills; downgraded findings
   with the reason.

End there. Do not offer a patch inside the report and do not start fixing.

## How the block is enforced

`.claude/hooks/pr-review-gate.mjs` (PreToolUse) denies `gh pr create`, `gh pr merge` and pushes/merges into the base
branch unless `verdict.json` says `PASS` for the exact current diff - any change after the review makes it stale.
The hook only sees commands run by Claude; it cannot stop a PR opened in the browser. Because this skill has
`disable-model-invocation: true`, when the hook blocks you, ask the user to run `/pr-self-review` - do not look for
another way to open the PR.

## Maintaining the mapping

`tokensPerBatch` in `routing.json` is the measured average of one reviewer (55 batches on 2026-12-15, before
`pr-reviewer` existed: 5.4M new tokens); correct it from a later digest.

`routing.json` is the only place that says which skill reviews which paths. A new skill directory that is not listed
there shows up as `unmappedSkills` in every run until it gets a rule or `"review": false`. `onion-architecture` is
already listed as optional and starts reviewing `server/` and `reviewer-core/` as soon as its folder exists.
