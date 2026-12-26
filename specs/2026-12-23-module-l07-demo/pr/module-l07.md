## What

Module L07: two features built in parallel in separate worktrees, then merged into this branch.

**Multi-Agent Review** (`feat/multi-agent-review`)
- Run several agents on one pull request in parallel, with the expected time and cost shown first.
- Live status for each agent; results in columns or tabs.
- Similar findings are grouped with each agent's original text kept, and "Where agents disagree" shows the differences.

**Export to CI** (`feat/export-to-ci`)
- `agent-runner/`: reviews a pull request in GitHub Actions and fails the check on blocking findings.
- A wizard on the agent's CI tab creates the workflow, the agent config and the runner, as a pull request or a zip.
- CI Runs reads the results back from GitHub and verifies each one before storing it.

**This repository uses it:** `.devdigest/` and `.github/workflows/devdigest-review.yml` are the wizard's zip export of Security Reviewer.

## How to review

About 58,000 added lines are generated twice over: `agent-runner/dist/index.cjs` and its exact copy `.devdigest/runner/index.cjs`.
Specs and plans: `specs/2026-12-22-multi-agent-review/`, `specs/2026-12-22-export-to-ci/`. Cost, time and conflicts: `docs/retro/ledger.md`, R3.

- The runner leaves only its own bundle out of the review and warns about it. A PR that changes only that file still passes the check, so a person has to look at it.
- The workflow takes the runner and the agent from the base branch, so on this pull request `devdigest-review` only prints a notice. It reviews the next ones.

## Before you run it

There are new migrations, and the server does not apply them at startup: `cd server && pnpm db:migrate`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
