# Multi-Agent Review Implementation Plan

**Goal:** a user starts up to 8 agents on one PR in parallel, compares and handles their findings on one page, and gets back to earlier runs without paying again.
**Spec:** `specs/2026-12-22-multi-agent-review/spec.md` (SPEC-05, approved with amendment 1); screens: `ui.md` next to it (binding)
**Execution mode:** multi-agent, 4 passes and one reserve pass for fixes (chosen by the owner, 2026-12-22)
**Plan files:** this file: shared sections, Execution, Verification, Tasks 1-8 (contracts, server). `plan-client.md`: Tasks 9-17 with its own rules. An implementer reads only the file its lane names in **Execution**.
**Architecture:** A new onion module `server/src/modules/multi-agent/` owns the parent run, estimates, comparison (computed on every read) and reading. Execution stays in `reviews`: `run-executor.ts` keeps the per-agent code, a new `multi-run.ts` runs the agents in parallel, holds the deadline and closes runs; `container.ts` hands it to the new module as a port.

**Assumptions** (A-H and client I-M: the "15 small assumptions" announced to the owner on 2026-12-22, no objection; N-P are new in this plan)
- A. Stored patches of the PR exist -> the start is accepted at once and the diff is loaded after the 202. No stored patch -> the diff is loaded before the answer and that same diff is used. Always one load per run. A diff that turns out empty after the start fails every agent with a reason.
- B. A closed run (Stop, deadline) is never written again by its late runner. Only for multi-agent runs.
- C. The duration of a stopped or timed-out agent counts from its own start to the closing; an agent closed before it started has none.
- D. Column order = order of `agent_ids`, kept by `ran_at` = start of the run + index in ms.
- E. An estimate takes the 5 newest matching runs; the cost is the median of the known costs among them.
- F. A learning keeps the finding id in `memory.sources` (Global Constraints); duplicates and "Learned" are found by it.
- G. The one-line range overlap of `eval/domain/validate.ts` is repeated: modules do not import each other.
- H. The log line of Stop has the kind `info`, so an open drawer raises no toast; the deadline line has the kind `error`.
- I-M concern the client only: `plan-client.md`. Also announced: dependencies are installed by the main session (done); the order of checks in **Execution** replaces the defaults of `/implement`.
- N. `multi_agent_runs.head_sha` is `NOT NULL` without a default: no code has ever written that table.
- O. A run that is `running` in the database but unknown to the process (the moment it ends) has the phase `reviewing`.
- P. A run whose agent runs were all deleted answers 200 with no columns, so the page can say it; the lists leave it out.

## Requirements
Text: `spec.md`; edge cases are covered through the criteria they name. Tasks 9-17 are in `plan-client.md`.

| ID | Tasks |
|---|---|
| AC-1 | 10 |
| AC-2 - AC-8, AC-11, AC-12, AC-72 | 10, 11 (AC-6, AC-7: 11) |
| AC-9, AC-10 | 4 |
| AC-13 | 7, 11 |
| AC-14, AC-76, AC-77 | 12 |
| AC-15 - AC-19, AC-27, AC-69 | 6 |
| AC-20 - AC-23, AC-25, AC-26, AC-67, AC-68, AC-81 | 5, 6 |
| AC-24, AC-65 | 7 |
| AC-28 | 5, 7, 15 |
| AC-29, AC-30, AC-32, AC-44, AC-55 | 15 (AC-32 also 16) |
| AC-31, AC-45, AC-52 | 16 |
| AC-33 - AC-41, AC-73, AC-75 | 3, 7 |
| AC-42, AC-43 | 17 |
| AC-46 - AC-51 | 8 (46-48, 50), 14 (49, 51), 16 |
| AC-53, AC-54, AC-56, AC-57 | 6, 7, 15 |
| AC-58 | 7, 8 |
| AC-59, AC-60 | main session (`measurement.md`) |
| AC-61 - AC-64 | 2, 6, 7 |
| AC-66 | 1 |
| AC-70, AC-78 | 7, 15 |
| AC-71, AC-80 | 11 (AC-80), 15, 16, 17 |
| AC-74 | 11, 15 |
| AC-79, AC-82 | 13 |
| NFR-1 | 7 |
| NFR-2, NFR-3, NFR-7 | 6 |
| NFR-4 | 9, 16 |
| NFR-5 | 6, 15 |
| NFR-6 | 9 - 17 |
| NFR-8 | 1, 2, 6 |

## Decisions
All by the owner, 2026-12-22, as recommended:
- 1a a running agent has a `phase`; 2a the finding card's chevron becomes a button, the contrast of the two reused components is the third accepted deviation; 3a at most 4 live logs on the PR page (AC-82) -> amendment 1.
- 4a: this worktree migrates the shared dev database; worktree B does not before our merge.
- Rec-1: estimates and the module skeleton in wave 1, the PR page link in wave 2. Rec-2: `FindingCard`, `RunTraceDrawer`, `CaseFromFindingDialog` move one level up. Rec-3: two plan files.
- Implementers write the tests of their own criteria; the checks afterwards are in **Execution**.

## Modules affected
| Module | What changes |
|---|---|
| `*/src/vendor/shared` | `contracts/observability.ts`, one field in `contracts/trace.ts` |
| `server/` | new module `multi-agent`; `reviews`: parallel path, closing, agent name, Learn; one migration |
| `client/` | see `plan-client.md` |

## Skills the implementer will apply
| Skill | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| `onion-architecture` | `server/src/modules/multi-agent/**`, `reviews/multi-run.ts`, `reviews/learn-service.ts`, `container.ts` | (1) New files in `reviews` never import `container.ts`, `db/**` or `repository*`: they take a narrow `Deps`; rows (`AgentRow`, `PullRow`) stay in the legacy `run-executor.ts`. (2) Services return domain types, `schemas.ts` maps them to the contract; only `container.ts` calls `new` on repositories and on `MultiRunCoordinator`. | yes |
| `drizzle-orm-patterns`, `postgresql-table-design` | `db/schema/runs.ts`, `multi-agent/repository.ts`, `reviews/repository/**` | (3) A multi-agent run is read with a fixed number of set queries (`inArray`), never one per agent or finding; every new foreign key has an index. | no |
| `zod`, `fastify-best-practices` | contracts, `schemas.ts`, `routes.ts` | (4) Every new route has `params`, `querystring`/`body` and `response` schemas and no `.parse` in the handler; no `.default()` in response schemas. | no |
| `security`, `typescript-expert` | all of the above | (5) Every lookup by id is scoped by `workspaceId`, an id of another workspace is a 404; new log lines carry ids, counts, statuses, durations and costs only. | no |

## INSIGHTS applied
All from `server/INSIGHTS.md`:
- A `running` row means "alive in this process" -> open runs live in the memory of `multi-run.ts`; the reaper at start covers a restart.
- A flag kept in memory is read BEFORE the database -> assumption O, Task 7.
- The route rate limit is off in tests -> the 429 test builds the app with `NODE_ENV=development` like `test/eval-runs-rate-limit.test.ts`.
- 8 server unit tests fail on Windows before any change: `indexer-pipeline` (6), `git-adapter-safety` (2).
- A full `vitest run` can show `.it` files as skipped -> look at the skipped count; repeat with `--no-file-parallelism`.

## Global Constraints
- **Not touched** (worktree B): `server/src/modules/ci/**`, `agent-runner/**`, `contracts/eval-ci.ts`, `.claude/hooks/agent-guard.mjs`, root `CLAUDE.md`, `scripts/run-checks.mjs`, `scripts/shared-sync-baseline.json`, `reviewer-core/**`, `server/src/platform/diff-parser.ts`. Also not: `mcp/`, `contracts/platform.ts`, `contracts/review-api.ts`, `server/src/modules/agents/**`, `server/src/modules/eval/**`.
- `server/src/db/migrations/**` changes only through `pnpm db:generate`. Only the main session runs `pnpm db:migrate`.
- Both copies of `vendor/shared` have the same bytes.
- `POST /pulls/:id/review` keeps its answers, its sequential execution and its Stop (AC-22). Existing `server/test/reviews*.test.ts` are not changed.
- A learning in `memory`: `scope 'repo'`, `kind 'learning'`, `repo_id` of the PR, `content` = title, rationale and suggestion (when present) joined by a blank line, `confidence`, `sources` = `[{ pr, context: "<file>:<start>-<end> · <agent>", finding_id, file, start_line, end_line, agent_name }]`, read with `sources->0->>'finding_id'`.
- The already changed `INSIGHTS.md`, `server/INSIGHTS.md` and the spec files are the owner's: not edited.
- No commits, pushes or pull requests - the owner does those.

## Execution
| Wave | Lane | Plan file | Tasks | Files only this lane changes | Starts when |
|---|---|---|---|---|---|
| 1 | A | `plan.md` | 1-4 | `*/src/vendor/shared/**`, `server/**`, `RunHistory.test.tsx` | - |
| 2 | A | `plan.md` | 5-8 | `server/**` | wave 1 is DONE, typecheck passes in `server` and `client` |
| 2 | B | `plan-client.md` | 9-13 | `client/**` | the same |
| 3 | A | `plan-client.md` | 14-17 | `client/**` | wave 2 is DONE and the files below are moved |
| reserve | - | the file of the finding | fixes only | - | see below |

**Before wave 3 the main session moves the files of Rec-2** (implementers write only through Edit/Write). From `client/src/app/repos/[repoId]`, a plain `mv`, nothing staged; until Task 14 repairs the imports the client does not compile:
```
mv "pulls/[number]/_components/FindingCard" "pulls/[number]/_components/CaseFromFindingDialog" "pulls/[number]/_components/RunTraceDrawer" "pulls/[number]/pr-context.tsx" _components/
```

**Where this differs from the defaults of `/implement`, the plan wins (owner, 2026-12-22):**
1. The prompt of a lane names the plan file of its row.
2. After wave 3: `node scripts/run-checks.mjs --it`. `FAIL` -> an implementer in fix mode, then the script again.
3. `architecture-reviewer` and `plan-verifier` once, in one message (the verifier gets both plan files). **No `/code-review`, `test-writer` or `doc-writer`.**
4. The main session does everything in **Verification**, `measurement.md` and `run-analysis.md` included.
5. **One** fix round for everything found in 3 and 4: one implementer, or two in parallel when the findings fall into `server` and `client`. Then `run-checks.mjs --it` again and a look at what was fixed. What is still open goes to the owner.
6. Commits only when the owner asks. Before a PR `origin/main` is merged into the branch (equal trees): without it the PR shows about 25 000 lines of L06.

## Tasks

### Task 1: Contracts in both copies
**Module:** `*/src/vendor/shared` · **Skills:** `zod` · **Covers:** AC-66, NFR-8
**Files:**
- Modify (both copies): `contracts/observability.ts` (multi-agent part, header comment), `contracts/trace.ts` (`RunSummary`)
- Modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/RunHistory/RunHistory.test.tsx` (the `run()` fixture gets `multi_agent_run_id: null`), `server/src/modules/reviews/repository/run.repo.ts` (`listRunsForPull` returns `multi_agent_run_id: null` until Task 2)
- Test: `server/test/multi-agent-contracts.test.ts`
**Consumes:** `spec.md`, "Contracts" (both tables).
**Produces** (snake_case, fields exactly as in the spec table; `AgentStats` and `Curator*` stay):
- `MULTI_AGENT_MAX = 8`; `MultiAgentRunStart` `{ agent_ids: uuid[] }`, 1-8, unique; `MultiAgentRunStarted` `{ id, pr_id, runs: { run_id, agent_id, agent_name }[] }`
- `AgentRunEstimate` `{ agent_id, duration_ms: number | null, cost_usd: number | null, runs_used }`
- `AgentColumnFinding`, `AgentColumn`, `LocationTake`, `Location`, `MultiAgentRunSummary`, `MultiAgentRun`; `Conflict` and `ConflictTake` are removed (no caller)
- `RunSummary.multi_agent_run_id: z.string().nullable()`

- [x] Write the test: a full `MultiAgentRun` parses; 0, 9 and repeated `agent_ids` and a malformed id fail; `findings: null` and `agent_id: null` parse.
- [x] Change both copies; correct the comment that names `GET /pulls/:id/multi-agent`.
- [x] Run `node scripts/check-shared-sync.mjs` in the root -> in sync, no new entry; `pnpm exec vitest run test/multi-agent-contracts.test.ts` and `pnpm typecheck` in `server`; `pnpm typecheck` in `client` -> pass.

### Task 2: Schema, migration, attribution of every agent run
**Module:** `server/` · **Skills:** `postgresql-table-design`, `drizzle-orm-patterns` · **Covers:** AC-61, AC-62 (ordinary runs), AC-63, AC-64, NFR-8
**Files:**
- Modify: `server/src/db/schema/runs.ts`; `server/src/modules/reviews/repository/run.repo.ts` and `repository.ts` (`createAgentRun`, `listRunsForPull`); `server/src/modules/reviews/service.ts` (`runReview` passes `agentName: agent.name`)
- Generate: `server/src/db/migrations/0021_*` via `pnpm db:generate`
- Test: `server/test/reviews-attribution.it.test.ts`
**Consumes:** Task 1.
**Produces:** `agent_runs.multi_agent_run_id` (uuid, null, FK to `multi_agent_runs`, `ON DELETE SET NULL`, index `agent_runs_multi_idx`), `agent_runs.agent_name` (text, null), `multi_agent_runs.head_sha` (text, not null), index `multi_agent_runs_pr_idx` on (`pr_id`, `ran_at`).

- [x] Write the test: start `{agentId}` through the route, rename the agent -> `GET /pulls/:id/runs` keeps the old name and `multi_agent_run_id` is null; delete the agent -> the name is still there; a row without a stored name -> the agent's current name, null when the agent is gone.
- [x] Change the schema, generate the migration once, read the SQL: only `ADD COLUMN`, one `ADD CONSTRAINT`, `CREATE INDEX`. Wrong SQL is corrected in the schema and reported.
- [x] The name in `listRunsForPull` is `run.agentName ?? agents.name ?? null`; `activeRunsForPull` and `GET /runs/:id/result` stay as they are.
- [x] Run `pnpm exec vitest run test/reviews-attribution.it.test.ts test/reviews.it.test.ts test/reviews-tx.it.test.ts` in `server` -> pass, 0 skipped.

### Task 3: Comparison of findings (pure)
**Module:** `server/` · **Skills:** `onion-architecture` · **Covers:** AC-33 - AC-41, AC-73, AC-75
**Files:**
- Create: `server/src/modules/multi-agent/domain/compare.ts`
- Test: `server/test/multi-agent-compare.test.ts`
**Consumes:** `Severity` as a type from `@devdigest/shared`.
**Produces:**
```ts
export interface ComparedAgent { runId: string; agentName: string | null; state: 'running' | 'result' | 'no_result' }
export interface ComparedFinding { id: string; runId: string; severity: Severity; title: string; file: string; startLine: number; endLine: number; confidence: number }
export interface ComparedLocation { file: string; startLine: number; endLine: number; title: string; isConflict: boolean;
  groups: { findingIds: string[] }[];
  takes: { runId: string; agentName: string | null; state: 'flagged' | 'did_not_flag' | 'no_result' | 'running'; severity: Severity | null; findingIds: string[] }[] }
export function titlesSimilar(a: string, b: string): boolean;
export function compareFindings(agents: ComparedAgent[], findings: ComparedFinding[]): ComparedLocation[];
```

- [x] Write the tests with the examples of the `Verify:` lines of AC-33 - AC-40, AC-73 and AC-75, word for word; also: a title of stop words only is similar to nothing; `start_line > end_line` counts as the reversed range; one agent twice at one place -> one group; one file-wide finding joins all of the file into one location with separate groups; no findings -> `[]`.
- [x] Implement: words by `/[\p{L}\p{N}]+/gu` on the lower-cased title; locations by a sweep over the findings of a file sorted by start line (keep the largest end line); groups by joining similar pairs inside a location.
- [x] Run `pnpm exec vitest run test/multi-agent-compare.test.ts` in `server` -> pass.

### Task 4: Module skeleton and estimates
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `zod` · **Covers:** AC-9, AC-10
**Files:**
- Create: `server/src/modules/multi-agent/domain/estimate.ts`, `ports.ts`, `service.ts`, `repository.ts`, `schemas.ts`, `routes.ts`
- Modify: `server/src/container.ts` (getter `multiAgent: MultiAgentRepo`, override `multiAgent`), `server/src/modules/index.ts` (`multiAgent`)
- Test: `server/test/multi-agent-estimate.test.ts`, `server/test/multi-agent-estimates.it.test.ts`
**Consumes:** `AgentRunEstimate` (Task 1); neighbour to copy: `server/src/modules/eval/`.
**Produces:** `GET /agents/run-estimates` -> `AgentRunEstimate[]`, one per agent of the workspace; `MultiAgentService(deps: MultiAgentDeps, log)`; `MultiAgentRepo.agentIds(workspaceId)` and `.recentRuns(workspaceId, perAgent): Promise<{ agentId: string; durationMs: number | null; costUsd: number | null }[]>`.

- [x] Write the unit test of `estimate(runs)`: the figures of AC-9 and AC-10; four values -> the mean of the middle two.
- [x] Write the `.it` test with the runs of AC-9: an older sixth run, a failed one, a `ci` one, one of another model -> no influence; runs of all PRs count.
- [x] Implement; the query ranks `done`, `local` runs whose provider and model equal the agent's current ones with `row_number()` per agent, newest first, and keeps 5.
- [x] Run `pnpm exec vitest run test/multi-agent-estimate.test.ts test/multi-agent-estimates.it.test.ts test/routes-smoke.test.ts` in `server` -> pass, 0 skipped.

### Task 5: Parallel execution, deadline and closing
**Module:** `server/` · **Skills:** `onion-architecture` · **Covers:** AC-20 - AC-23, AC-25, AC-26, AC-28 (`phase`), AC-67, AC-68, AC-81
**Files:**
- Create: `server/src/modules/reviews/multi-run.ts`
- Modify: `reviews/run-executor.ts`, `reviews/repository/run.repo.ts` and `repository.ts` (`closeAgentRun`, a strict `completeAgentRun`), `reviews/service.ts` (`cancelRun`), `server/src/container.ts` (getter `multiRuns`, override `multiRunDeadlineMs`)
- Test: `server/test/multi-run.test.ts` (hermetic: fake source, fake timers)
**Consumes:** `executeRuns`, `runOneAgent`, `traceFromBuffer`, `loadDiff`; `RunBus` semantics in `server/CLAUDE.md`, Gotchas.
**Produces:**
```ts
// reviews/multi-run.ts - knows no rows, no container
export interface OpenedReview { // built by ReviewRunExecutor.openMulti
  headSha: string; hasDiff: boolean;
  agents: { id: string; name: string; provider: string; model: string }[]; // order of agentIds
  prepare(runIds: string[], log?: Log): Promise<(index: number) => Promise<void>>; // one shared diff + intent; rejects with a readable reason
  closedTrace(index: number, runId: string, durationMs: number): RunTrace;
}
export interface MultiRunDeps {
  source: { openMulti(workspaceId: string, prId: string, agentIds: string[]): Promise<OpenedReview | undefined> }; // undefined: PR or an agent is not in the workspace
  runs: { closeAgentRun(runId: string, v: { status: 'failed' | 'cancelled'; error: string; durationMs: number | null }, trace: RunTrace): Promise<boolean> };
  runBus: Pick<RunBus, 'publish' | 'cancel' | 'complete' | 'settle'>;
  deadlineMs: number; // 600_000
}
export class MultiRunCoordinator {
  open(workspaceId: string, prId: string, agentIds: string[]): Promise<MultiRunTarget | undefined>; // headSha, hasDiff, agents, start()
  phase(runId: string): 'preparing' | 'reviewing' | null;
  stop(runId: string): Promise<boolean>; // false: not an open run of a multi-agent run
}
// MultiRunTarget.start(run: { startedAt: Date; runIds: string[] }, onFinished: () => void, log?: Log): void
```

- [x] Write the tests: all agents start only after `prepare` and at the same time; one rejects -> the others finish; `stop` during the preparation -> that agent never starts; `stop` during the review -> closed at once, `closeAgentRun` once, the trace holds the reason; 10 minutes after `startedAt` (preparation included) -> only the open ones are closed as `failed`, "Timed out after 10 minutes"; a preparation that never ends -> all closed; one that ends after the closing starts nobody; a rejected one -> all `failed` with its reason; `onFinished` exactly once in every case, also when the last runner never returns.
- [x] `closeAgentRun`: one transaction - update only `WHERE status = 'running'` (tokens and findings 0, `grounding '0/0 passed'`, cost and score null, given status, error, duration), then save the trace; no row updated -> false and no trace.
- [x] Closing, one private method for Stop, deadline and failed preparation: publish the reason (H), build the trace from the buffer, `closeAgentRun`, **then** `runBus.cancel` and `runBus.complete`, drop the run from the open ones. The order matters: a cancel flag set first lets the runner write `cancelled` over a timeout. False from `closeAgentRun` = the runner was first: leave the run to it. Stop stores the error "Cancelled by user".
- [x] `run-executor.ts`: extract the shared preparation and the per-agent body with its log lines out of `executeRuns` and use them in both paths. `openMulti` loads the PR, the repository and the agents, decides `hasDiff` by assumption A, and keeps the reason of a preloaded fallback for the run log. In the multi-agent path `runOneAgent` is strict: a `RunCancelledError` stores nothing, another error is stored (status, then trace) only if the run was still `running`. Today `completeAgentRun` also accepts a row that already has the new status (`run.repo.ts:196`): the strict call must not, or a late error overwrites a timeout.
- [x] `cancelRun`: `if (await this.container.multiRuns.stop(runId)) return;`, the rest unchanged. The container builds one cached coordinator with a `ReviewRunExecutor` as the source. The timer is `unref`ed and cleared at the end.
- [x] Run `pnpm exec vitest run test/multi-run.test.ts test/reviews-cancel.it.test.ts test/reviews.it.test.ts test/reviews-tx.it.test.ts` in `server` and `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations.

### Task 6: Start route
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `fastify-best-practices` · **Covers:** AC-15 - AC-23, AC-25 - AC-27, AC-53, AC-54, AC-56, AC-57, AC-61, AC-62, AC-67 - AC-69, AC-81, NFR-2, NFR-3, NFR-5, NFR-7, NFR-8
**Files:**
- Create: `server/src/modules/multi-agent/domain/totals.ts`
- Modify: `multi-agent/ports.ts`, `service.ts`, `repository.ts`, `schemas.ts`, `routes.ts`
- Test: `server/test/multi-agent-start.it.test.ts`, `server/test/multi-agent-rate-limit.test.ts`, `server/test/multi-agent-totals.test.ts`
**Consumes:** `container.multiRuns` (Task 5: `open`, `phase`, `start` of the target), declared in `ports.ts` as the interface `MultiRunExecution`; the columns of Task 2.
**Produces:** `POST /pulls/:id/multi-agent-run`; `runTotals(runs: { status: string | null; durationMs: number | null; costUsd: number | null }[]): { status: 'running' | 'finished'; totalDurationMs: number | null; totalCostUsd: number | null; costComplete: boolean }`.

- [x] Write the test of `runTotals`: the cases of AC-53, AC-54, AC-56, AC-57; a running agent without a cost leaves `costComplete` true; no known cost -> null, not 0.
- [x] Write the `.it` tests with gated models as in `reviews-cancel.it.test.ts` (one gate per agent): the `Verify:` lines of AC-15 - AC-23, AC-26, AC-61, AC-62, AC-69 (AC-20: one `git.diff` call, one intent request; AC-22: `{all: true}` has one open model request at a time and no parent); with `multiRunDeadlineMs` of some 100 ms AC-67, AC-68 (after the deadline and after Stop the model answers, in a second case throws) and AC-81; AC-25 with a diff that becomes empty after the start; AC-27 with rows inserted as `running` before `buildApp`; NFR-2 = 4 requests; NFR-7 = exactly two parent lines without finding text.
- [x] Implement `service.start`: `open` -> 404 when undefined -> `hasDiff` false: `AppError('no_diff', …, 422)` -> `withLockedPull(workspaceId, prId, fn)` (`SELECT … FOR UPDATE` on the PR): a multi-agent run of this PR with a `running` agent run -> `AppError('multi_run_in_progress', …, 409, { id })`; else insert the parent (`head_sha` of the opened PR) and one agent run per agent (`status 'running'`, `source 'local'`, `agent_name`, provider, model, `ran_at` by assumption D) -> commit -> `start` -> 202.
- [x] `onFinished` reads the statuses once and logs the second line (id, count per status, duration, cost) with `runTotals`.
- [x] Rate limit 10 per minute as on `/pulls/:id/review`; the test sends 11 invalid bodies -> ten 422, then 429.
- [x] Run `pnpm exec vitest run test/multi-agent-totals.test.ts test/multi-agent-start.it.test.ts test/multi-agent-rate-limit.test.ts` in `server` -> pass, 0 skipped.

### Task 7: Reading a run and the lists
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `zod` · **Covers:** AC-13, AC-24, AC-28, AC-33 - AC-41, AC-53 - AC-58, AC-61 - AC-65, AC-70, AC-73, AC-75, AC-78, NFR-1
**Files:**
- Modify: `multi-agent/ports.ts`, `service.ts`, `repository.ts`, `schemas.ts`, `routes.ts`
- Test: `server/test/multi-agent-read.it.test.ts`
**Consumes:** `compareFindings` (Task 3), `runTotals` (Task 6), `MultiRunExecution.phase`, the shape of `memory.sources` (Global Constraints).
**Produces:** `GET /multi-agent-runs/:id` -> `MultiAgentRun`; `GET /repos/:id/multi-agent-runs?pr_id=` -> `MultiAgentRunSummary[]`.

- [x] Write the tests on stored rows: the `Verify:` lines of AC-24, AC-36, AC-38 (failed, cancelled, deleted review), AC-41 and AC-58 (every provider throws, the reads still answer), AC-56, AC-57, AC-63 - AC-65, AC-70, AC-75; columns in the order of the start after an agent was renamed; `learned` true for a finding with a learning; 404 for an unknown id and a run of another workspace; all agent runs deleted -> 200 with `columns: []`, `status 'finished'`, absent from the list; list: 12 runs on 2 PRs -> the 10 newest, `pr_id` filter, empty for a PR of another repository, 404 for an unknown repository, 422 for a malformed `pr_id`; NFR-1: 8 agents x 50 findings -> under 1 s.
- [x] Implement: ask `phase` BEFORE the read that decides the status. Set queries: the parent with its PR, its agent runs with the agents (order `ran_at`, `id`), their reviews (newest per run), findings, learned ids. `result` = `done` with an existing review; everything else that is not running = `no_result`. Findings in a column by severity, file, line. `score`, `cost`, `duration` come from `agent_runs`, `verdict` and `summary` from the review.
- [x] The list keeps only parents that still have an agent run (`EXISTS`) and computes totals with `runTotals` from one query over the runs of the 10 parents.
- [x] Run `pnpm exec vitest run test/multi-agent-read.it.test.ts` in `server` -> pass, 0 skipped.

### Task 8: Learn
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `zod` · **Covers:** AC-46 - AC-48, AC-50, AC-58
**Files:**
- Create: `server/src/modules/reviews/learn-service.ts`, `server/src/modules/reviews/repository/learning.repo.ts`
- Modify: `reviews/ports.ts` (`LearningRepo`, `LearnDeps`), `reviews/domain.ts` (`learningOf(finding)` -> content and source), `reviews/schemas.ts` (response and mapper), `reviews/routes.ts`, `server/src/container.ts` (getter `learnings`)
- Test: `server/test/reviews-learn.it.test.ts`
**Consumes:** the `memory` table; the learning shape in Global Constraints.
**Produces:** `POST /findings/:id/learn` (no body) -> 200 `{ finding: FindingRecord, memoryId: string }`; 404 when the finding is gone or in another workspace.

- [x] Write the tests: the `Verify:` lines of AC-46 - AC-48 and AC-50 (the prompt of a later review, captured by a mock model, does not hold the learning's text); the stored agent name in the source after the agent was deleted; 404; no model request.
- [x] Implement: read the finding with its review, PR and run in one query, look for an existing learning by `finding_id`, return it or insert one. The loop `FINDING_ACTIONS` in `routes.ts` stays; add the route next to it.
- [x] Run `pnpm exec vitest run test/reviews-learn.it.test.ts` in `server` and `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations.

## Verification
Run by the main session after wave 3 (order in **Execution**).

**Before `pnpm db:migrate`, check again:** (a) `docker exec devdigest-postgres psql -U devdigest -d devdigest -tAc "select count(*), max(created_at) from drizzle.__drizzle_migrations"` -> `21|1797701706510` (0020 is the last). Another answer means that worktree B has migrated the shared database: stop and ask the owner, drizzle would silently skip our older migration. (b) `select count(*) from multi_agent_runs` -> 0. (c) No other API process uses this database: an API that starts or restarts (also `pnpm dev` of another worktree) marks all `running` runs as failed.

| Command or look | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/run-checks.mjs --it` | root | yes | `RESULT: PASS`; no skipped `.it` files |
| `pnpm db:migrate`, then `\d agent_runs` in `psql` | `server` | yes | the two new columns exist |
| `./scripts/e2e.sh` | root | yes | the existing flows pass |
| AC-1, AC-6: picker with several agents, none, a merged PR; Configure run without a PR, with a PR with and without history | browser | yes | `ui.md` 1, 2 |
| AC-28, AC-29, AC-42, AC-45, AC-80: 3 agents, one failing; compare with the design artboards | browser | yes | `ui.md` 3-5, 8; a status changes within 5 s |
| AC-14, AC-74, AC-78, AC-79: come back from the sidebar, Recent runs, the PR page | browser | yes | the same run opens; nothing is started |
| NFR-4, AC-82: 8 running agents; Accept on a finished finding; open one drawer; Agent runs of the PR page | browser | yes | shown within 2 s; 0, then 1 live stream; 4 streams and the caption |
| NFR-6: keyboard only, both themes, contrast | browser | yes | holds, except the three deviations |
| NFR-5, NFR-7: the API log of a run with one failing agent | terminal | yes | two lines for the parent; ids, counts, costs only |
| AC-59, AC-60: 1 agent, then 3 with that agent, on one PR and commit; `measurement.md` in this folder | browser | yes | figures equal the pages, traces and `GET /pulls/:id/intent` |
| `run-analysis.md` in this folder: tokens and cost per role, time, findings per check, changed lines by category against `698b197`, purpose of each file | root | no | real session logs and `git diff --numstat 698b197`, untracked files included |

## Out of scope
- The Non-goals of the spec; README and `CLAUDE.md` updates; new e2e flows; any change in `mcp`, `e2e`, `reviewer-core`.

## Risks
- **The executor refactoring breaks ordinary reviews:** their existing tests run unchanged in Task 5.
- **A schema change after `db:migrate`** needs a new migration `0022`; an applied file is never regenerated.
- **Merge with worktree B:** `nav.ts` and its test, `modules/index.ts`, `container.ts` and the migration journal will conflict; B regenerates its migration.

## Open questions
- The owner of worktree B has not confirmed the attribution, the ownership table and "no migration before our merge". Nothing here waits for it; it could touch Tasks 1 and 2.

## For reviewers
- **Architecture:** `multi-agent` reaches `multi-run.ts` in `reviews` only through the port `MultiRunExecution` and the container; its `repository.ts` reads tables of other modules itself, as `eval` does.
- **Security:** new inputs are `agent_ids`, ids in paths and `pr_id`; provider error texts and model findings reach a new page; learnings are sent to no prompt; no new outbound call.
