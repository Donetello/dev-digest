# Eval Pipeline Implementation Plan - part 2: server (Tasks 2-9)

Part of `plan.md` next to this file: its Goal, Assumptions A-P, Decisions, Skills table, INSIGHTS applied, Global
Constraints, Execution and Verification hold here; read them first. Lane A: wave 2 = Tasks 2-6, wave 3 = Tasks 7-9.
All commands run in `server/`. Test files are `server/test/<name>.test.ts`. Hermetic tests use in-memory ports built
from domain types; `*.it.test.ts` use `startPg()` / `dockerAvailable()` from `test/helpers/pg.ts` and `buildApp`
(pattern: `test/conventions-routes.it.test.ts`), run with `--no-file-parallelism`.

## Module layout (`server/src/modules/eval/`)
| File | Ring | Holds |
|---|---|---|
| `domain/types.ts` | domain | `CaseRecord`, `CaseSnapshot`, `AgentConfigSnapshot`, `RunRecord`, `TrialResultRecord`, `Owner = { kind: 'agent' | 'skill'; id }`, constants `TRIAL_DEADLINE_MS = 180_000` |
| `domain/validate.ts`, `domain/scoring.ts`, `domain/compare.ts`, `domain/prompt.ts` | domain | pure rules (Task 3) |
| `ports.ts` | application | `EvalRepo`, `EvalDeps`, `Log` |
| `service.ts` | application | cases + draft (`EvalCasesService`) |
| `run-executor.ts`, `run-service.ts`, `read-service.ts` | application | Tasks 5, 6, 7 |
| `repository.ts` | infrastructure | `EvalRepository implements EvalRepo`, the only Drizzle file; reads foreign tables itself |
| `schemas.ts`, `routes.ts` | presentation | Zod from `contracts/eval.ts`, DTO mappers, one Fastify plugin |

`EvalDeps` = `{ evalRepo: EvalRepo; git: { diff(repo: { owner: string; name: string }, base: string, head: string): Promise<UnifiedDiff> }; llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider> }` - the `Container` satisfies it structurally (`container.git`, `container.llm`, new getter `container.evalRepo`). Services take `(deps: EvalDeps, log: Log)`; routes pass `app.container, app.log`. One `EvalRunService` instance per plugin holds the in-memory state (Task 6).

## Tasks

### Task 2: Tables and two generated migrations
**Module:** `server/` · **Skills:** `drizzle-orm-patterns`, `postgresql-table-design` · **Covers:** AC-14, AC-83 (by FK), NFR-3 (indexes)
**Files:**
- Modify: `server/src/db/schema/eval.ts`, `server/src/db/schema.ts` (import at line 38 and entries at lines 76-77)
- Generate: two files in `server/src/db/migrations/` (+ `meta/`) via `pnpm db:generate`
- Test: `test/eval-schema.it.test.ts`
**Consumes:** nothing. **Produces:** tables `eval_cases`, `eval_datasets`, `eval_runs`, `eval_case_results` (Drizzle exports `evalCases`, `evalDatasets`, `evalRuns`, `evalCaseResults`).

Columns (`now()` from `./_shared`; FK = `references(..)`; every FK column indexed):
- `eval_cases`: `id`, `workspace_id` FK workspaces CASCADE, `agent_id` FK agents CASCADE null, `skill_id` FK skills CASCADE null, `name`, `input_diff` text, `pr_meta` jsonb `{title, description}`, `expectations` jsonb, `source_kind` text enum `finding|manual`, `source_finding_id` FK findings **SET NULL** null, `source_repo` text null, `source_pr_number` int null, `revision` int default 1, `created_at`, `updated_at`. CHECK `num_nonnulls(agent_id, skill_id) = 1`; unique indexes on `(agent_id, lower(name))` and `(skill_id, lower(name))` (partial `WHERE … IS NOT NULL`).
- `eval_datasets`: `agent_id` / `skill_id` FK CASCADE (same CHECK, each unique), `version` int default 0.
- `eval_runs`: `id`, `workspace_id` FK CASCADE, `agent_id` / `skill_id` FK CASCADE (same CHECK), `host_agent_id` FK agents **SET NULL** null, `owner_name`, `scope` enum `full|single_case`, `case_id` uuid null (no FK), `status` enum `running|done|failed|cancelled`, `error` text null, `started_at`, `finished_at` null, `trials`, `agent_version`, `skill_version` null, `provider`, `model`, `strategy`, `system_prompt`, `dataset_version`, `cases_snapshot` jsonb, `case_trials_total`, `case_trials_completed` default 0, `recall` / `precision` / `grounding_pass_rate` double null, `invalid_citations` / `unlabelled` / `cases_total` / `cases_passed` / `cases_error` int default 0, `cost_usd` double null, `duration_ms` int null. Indexes `(agent_id, scope, started_at)`, `(skill_id, scope, started_at)`, `(workspace_id, scope, started_at)`, `(status)`.
- `eval_case_results`: `id`, `run_id` FK eval_runs CASCADE, `case_id` uuid (no FK: cases may be deleted, AC-23), `case_revision`, `trial`, `status` enum `passed|failed|error`, `error` null, `grounded` jsonb, `dropped` jsonb, `found_expectation_ids` jsonb, `returned` / `must_find_total` / `must_find_found` / `tp` / `violations` / `unlabelled` int, `duration_ms`, `cost_usd` double null, `finished_at`. Indexes `(run_id)`, `(case_id, finished_at)`.

- [ ] Step 1: remove `evalCases` / `evalRuns` from `eval.ts` and `schema.ts` (keep `conformanceChecks`, `composedReviews`), run `pnpm db:generate` -> one migration with two `DROP TABLE`. If drizzle-kit asks any question, answer nothing, stop and report.
- [ ] Step 2: add the four tables, run `pnpm db:generate` -> one migration with only `CREATE` statements. Read both SQL files: CHECKs, partial unique indexes and FK actions are there.
- [ ] Write `eval-schema.it.test.ts`: a case with both owners null and one with both set fail; two names differing only in case for one agent fail; deleting the agent removes its cases, dataset row and runs (AC-83), deleting the skill likewise; deleting the PR (cascade to findings) sets `source_finding_id` to null and keeps the case (AC-14).
- [ ] Run `pnpm typecheck` and `pnpm exec vitest run test/eval-schema.it.test.ts --no-file-parallelism` -> pass (skipped without Docker).

### Task 3: Domain rules - validation, scoring, comparison, prompt pieces
**Module:** `server/` · **Skills:** `onion-architecture` · **Covers:** AC-17 - AC-19, AC-44 - AC-56, AC-77 - AC-79, AC-88, AC-91 (rules)
**Files:**
- Create: `server/src/modules/eval/domain/{types,validate,scoring,compare,prompt}.ts`
- Test: `test/eval-scoring.test.ts` (in `verify:l06`), `test/eval-domain.test.ts`
**Consumes:** `@devdigest/shared` types `UnifiedDiff`, `Finding`, `EvalExpectation`; `wrapUntrusted` from `@devdigest/reviewer-core`.
**Produces:**
- `hunkLines(diff: UnifiedDiff): Map<string, Set<number>>` - the rule of `buildLineIndex` (`reviewer-core/src/grounding.ts:24-39`, not exported): `newLineNumbers`, else `newStart … newStart + max(newLines, 1) - 1`.
- `validateCaseContent(diff, expectations): { ok: true } | { ok: false; code: 'invalid_diff' | 'expectation_out_of_diff' | 'conflicting_expectations'; index?: number }` - no file -> `invalid_diff`; first expectation whose file is absent or whose range misses every hunk line -> its index; a `must_find` and a `must_not_flag` on one file with overlapping inclusive ranges -> conflict.
- `scoreTrial({ expectations, grounded: Finding[], dropped: { finding: Finding; reason: string }[] })` -> `{ grounded: (finding + matched_expectation_ids)[], dropped, foundIds, mustFindTotal, mustFindFound, tp, violations, unlabelled, returned, passed }`. Match = same `file` and overlapping `[start_line, end_line]` (both ends included), nothing else compared. TP = grounded findings matching >= 1 `must_find`; violation = grounded findings matching >= 1 `must_not_flag` (one finding can be both, EC-41); empty expectation list -> every grounded finding is a violation (AC-49); unlabelled = grounded findings matching nothing and not counted as violation; `returned` = grounded + dropped; passed = every `must_find` found and 0 violations.
- `aggregateRun(results: TrialResultRecord[], trials: number)` -> `{ recall, precision, grounding_pass_rate, invalid_citations, unlabelled, cases_total, cases_passed, cases_error, cost_usd, status: 'done' | 'failed', error }`: per trial pool the non-error results (recall = found / total `must_find`, precision = TP / (TP + violations), grounding = grounded / returned; each null when its denominator is 0); run value = mean of trials that have a value, else null; `invalid_citations` = sum of dropped; a case passes when it passed in every non-error trial, is `error` when all its trials erred; cost = sum, null if any result's cost is null (errored trials have null); all results error -> `failed` with the first error by (case order, trial).
- `caseFingerprint(snapshotCase)` - stable JSON of `input_diff`, `pr_meta`, `expectations` (keys sorted).
- `compareRuns(older, newer)` -> `{ dataset_differs, shared: { cases, older: Metrics, newer: Metrics }, changed_cases }`: shared = same case id with equal fingerprint in both snapshots; metrics = `aggregateRun` on each run's results of shared cases; changed = shared cases whose run result (AC-55: passed / failed / error) differs.
- `evalSkillBlock(skill)` - exactly the text of `formatSkillBlock` (`reviews/helpers.ts:118-120`); `activeSkillLinks(links)` - rule of `activeSkills` (`helpers.ts:126-128`); `evalTaskLine(title)` - the text of `taskLine` (`helpers.ts:90-102`) with the first sentence "Review this pull request. Its title is author-controlled data:" and only the `pr-title` block; `diffFromPatches(files: { path; patch: string | null }[])` - the text assembly of `diffFromPrFiles` (`reviews/diff-loader.ts:38-49`). Copies, because the module may not import `reviews/**` (Decision Rec-4).

- [ ] Write `eval-scoring.test.ts`: every "Verify: test" of AC-45 - AC-56 with the numbers of the spec, EC-18, EC-41, AC-38 status; AC-44 / AC-79: score and aggregate stored outputs with a fake `LLMProvider` whose methods throw and count calls -> results correct, 0 calls; plus a check that the import lines of `domain/scoring.ts` and `domain/compare.ts` name only `./…`, `zod` or type-only `@devdigest/shared`.
- [ ] Write `eval-domain.test.ts`: AC-17 (`hello` -> `invalid_diff`), AC-18 (900-910 -> index; a context line inside a hunk -> ok), AC-19 (10-12 vs 12-14); parity: on a fixture diff, a range passes `validateCaseContent` iff `groundFindings` (`@devdigest/reviewer-core`, `fullFileKinds: []`) keeps a finding with that file and range; AC-88 (8 vs 10 cases, 7 shared), EC-36 (edited case not shared), AC-91 (exactly the two flipped cases); `evalSkillBlock` equals `formatSkillBlock` from `src/modules/reviews/helpers.ts` for one sample (tests may import it).
- [ ] Implement the five files. Run `pnpm exec vitest run test/eval-scoring.test.ts test/eval-domain.test.ts` -> pass.

### Task 4: Cases, dataset version and the draft from a finding
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `fastify-best-practices`, `zod` · **Covers:** AC-6 - AC-14, AC-16, AC-17 - AC-20, AC-22, AC-26 (server), AC-84, NFR-2
**Files:**
- Create: `server/src/modules/eval/{ports,service,repository,schemas,routes}.ts`, `test/helpers/eval-memory-repo.ts` (in-memory `EvalRepo` of domain types, extended in Tasks 5-7)
- Modify: `server/src/container.ts` (getter `evalRepo` typed `EvalRepo`, override `evalRepo?` in `ContainerOverrides`), `server/src/modules/index.ts` (`evalPipeline` entry)
- Test: `test/eval-cases-service.test.ts`, `test/eval-cases-routes.it.test.ts`
**Consumes:** Tasks 2, 3; contracts of Task 1; `parseUnifiedDiff` (`platform/diff-parser.ts`); errors from `platform/errors.ts`.
**Produces:** routes `GET /findings/:id/eval-case-draft`, `GET /eval-cases?owner_kind&owner_id` (`EvalCaseList`), `GET /eval-cases/:id`, `POST /eval-cases` (201), `PUT /eval-cases/:id`, `POST /eval-cases/:id/expectations` (201), `DELETE /eval-cases/:id` (204); `EvalRepo` case methods and `datasetVersion(owner)`, `lastResults(caseIds)`.

Service rules (all workspace-scoped; unknown owner, case or finding -> 404):
- Create / update / append: parse the diff, `validateCaseContent` -> 422 with the code and `details: { index }`; name taken by another case of the owner (ignoring case) -> 409 `name_taken` (also map the unique-index violation to it); assign missing expectation ids (A-N). A save from a finding (`source_finding_id`) checks the finding is decided and stores source repo `owner/name` and PR number.
- Write the case and `eval_datasets.version + 1` (upsert) in one transaction on create, delete, and on an update whose name, diff, PR meta or expectations differ (deep equality); such an update also does `revision + 1`. An update without change writes nothing (AC-22).
- Append: an expectation whose `source_finding_id` is already in the case -> 409 `duplicate_expectation`; validated against the stored diff, which is never changed (AC-12).
- Draft: check in this order: finding missing -> 404; neither accepted nor dismissed -> 409 `finding_not_decided`; review's agent missing -> 409 `agent_missing`; diff: `deps.git.diff({owner,name}, pr.base, pr.headSha)` if it returns files (`.raw`), else `diffFromPatches(repo.prPatches(prId))`; 0 files -> 422 `no_diff`. Expectation kind from the decision, copies file, lines, severity, category, title, `source_finding_id`. `existing_cases` = the agent's cases with the same source repo and PR number. Stores nothing (AC-10).
- `last_result` per assumption O, `stale` when the case revision differs, `never_run` without result.
- Body limit stays 1 MiB (`app.ts:50`); Fastify answers 413 itself.

- [ ] Write `eval-cases-service.test.ts` (in-memory repo, fake `git`): AC-6 (all fields + the one existing case), AC-7, AC-8, AC-9, AC-10 (no write call), AC-12, AC-13, AC-16 (`source.kind = "manual"`, owner), AC-17 - AC-20, AC-22 (+3 over create/edit/delete, +0 for an unchanged save), `last_result` never_run / stale.
- [ ] Write `eval-cases-routes.it.test.ts`: AC-11 (save from a finding, delete the PR -> same diff, meta, expectations), AC-14 (`source.available` false), AC-20 (`stripe-key-leak` vs `Stripe-Key-Leak` -> 409), AC-84 (0 and 81 chars -> 422, 80 stored), NFR-2 (1.2 MiB diff -> 413, 51 expectations -> 422), AC-7 on a PR without `pr_files` and clone, another workspace's case -> 404.
- [ ] Implement inward-out (ports -> service -> repository -> container -> schemas -> routes). Run both tests (`--no-file-parallelism` for the it-test) -> pass.

### Task 5: The run executor (one review per case trial, scoring, cancel, deadline)
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-29, AC-30, AC-31, AC-37, AC-38, AC-40, AC-44, AC-57, AC-75 (prompt), AC-80, AC-85, NFR-1, NFR-4, NFR-5, NFR-7
**Files:**
- Create: `server/src/modules/eval/run-executor.ts`
- Modify: `ports.ts`, `repository.ts`, `test/helpers/eval-memory-repo.ts`
- Test: `test/eval-run-snapshot.test.ts` (in `verify:l06`)
**Consumes:** Task 3 domain; `reviewPullRequest` from `@devdigest/reviewer-core`; `parseUnifiedDiff`.
**Produces:** `class EvalRunExecutor { constructor(deps: EvalDeps, log: Log); execute(run: RunRecord, ctx: { llm: LLMProvider; skillBlocks: string[]; isCancelled(): boolean }): Promise<void> }`; repo methods `recordTrialResult(runId, result): Promise<boolean>` (insert result + `case_trials_completed + 1` in one transaction, only while the run is `running`), `listResults(runId)`, `finishRun(runId, patch): Promise<boolean>` (only while `running`).

Behaviour:
- Works only on `run.cases_snapshot` and the run's own config fields (AC-29); for each snapshot case in order, for trial 1..`run.trials`: stop if `isCancelled()`; call `reviewPullRequest({ systemPrompt, model, diff: parseUnifiedDiff(case.input_diff), llm, strategy, task: evalTaskLine(title), sessionId: 'eval:<runId>', checkCancelled })`, adding `skills` only when `skillBlocks` is non-empty and `prDescription` only when the description is non-empty; nothing else (no intent, specs, callers, repoMap, memory, no `maxRetries` override).
- Deadline: race the call with a `TRIAL_DEADLINE_MS` timer (cleared after); on expiry the trial is `error` with message `timeout`; `checkCancelled` throws once the run is cancelled or the deadline passed, so map-reduce sends no further chunk. The abandoned promise's outcome is ignored.
- After the call: if cancelled -> return without writing (AC-85). Success -> `scoreTrial` on `outcome.review.findings` and `outcome.dropped`, cost `outcome.costUsd`; failure -> status `error`, its message, cost null, no retry of the trial (NFR-4). `recordTrialResult` false -> return.
- End: `aggregateRun(listResults)`, `finishRun` with status, error, metrics, cost, `duration_ms`, `finished_at`.
- Logs (NFR-7), never content: per errored trial `log.warn({ runId, caseId, code }, 'eval: case trial error')` (`code` = `timeout` or the error name); at the end `log.info({ runId, ownerKind, ownerId, status, completed, total, durationMs }, 'eval: run finished')`. Creates no `agent_runs`, `reviews`, `findings` (AC-31).

- [ ] Write `eval-run-snapshot.test.ts` with fake `LLMProvider`s (gated, failing, never-answering, counting) returning a `Review` fixture: AC-29 / AC-80 (start with a gated model, change the in-memory case diff and expectations and the agent prompt, release -> the request holds the old diff and prompt, the stored result is scored on the old expectations); AC-30 (the messages hold diff, prompt, one skill block, title, description, and none of the intent / project-context / callers / repo-map / memory section headers of `reviewer-core/src/prompt.ts`); AC-37 (case 2 of 3 throws -> error, 1 and 3 scored, `done`; with `vi.useFakeTimers` a never-answering case 2 -> `error` `timeout` after 180 s, case 3 runs); AC-38; AC-40 (completed +1 per trial); AC-57 (all stored fields); AC-85 (cancel while case 2 waits -> case 1 scored, 2-4 no result); NFR-1 (3 cases x 2 trials single-pass -> 6 calls); NFR-5 / NFR-7 (captured log calls: only the two kinds above, none contains `sk_live_TEST` from the case diff).
- [ ] Implement. Run `pnpm exec vitest run test/eval-run-snapshot.test.ts` -> pass.

### Task 6: Start, cancel, Run all agents, restart reaper
**Module:** `server/` · **Skills:** `onion-architecture`, `fastify-best-practices`, `zod` · **Covers:** AC-27, AC-28, AC-31, AC-32 - AC-36, AC-39, AC-41, AC-62, AC-75, AC-86, AC-87 (cancel side)
**Files:**
- Create: `server/src/modules/eval/run-service.ts`
- Modify: `ports.ts`, `repository.ts`, `schemas.ts`, `routes.ts`, `test/helpers/eval-memory-repo.ts`, `server/src/app.ts` (reaper after the reviews reaper, lines 102-107, same try/catch shape)
- Test: `test/eval-run-service.test.ts`, `test/eval-runs-routes.it.test.ts`
**Consumes:** Tasks 2-5.
**Produces:** `POST /agents/:id/eval-runs` and `POST /skills/:id/eval-runs` (202 `EvalRun`), `POST /eval-runs/all-agents` (202 `EvalRunAllResult`), `POST /eval-runs/:id/cancel` (200 `EvalRun`); `EvalRunService.reapStaleRuns(): Promise<number>`.

Start (`start(workspaceId, owner, body)`):
1. Synchronously, before any `await`, reserve the owner in an in-memory `Set` (`agent:<id>` / `skill:<id>`); taken -> 409 `eval_run_in_progress`; release on every failure path and when the run ends.
2. Load the agent (`agentForRun`: provider, model, strategy, system prompt, version, enabled, name) or the skill (`skillForRun`: name, type, version, description, body) plus its host agent -> 404 if missing.
3. Cases: `case_id` -> that case of the owner (404 otherwise), scope `single_case`, trials 1; else all cases: 0 -> 422 `no_cases`, > 50 -> 422 `too_many_cases`.
4. A `running` row of the owner in the DB -> 409 `eval_run_in_progress`.
5. `await deps.llm(provider)`; a `ConfigError` -> 422 `llm_key_missing`, no row stored.
6. Skill blocks: agent -> `activeSkillLinks(repo.skillLinksOf(agentId))` mapped by `evalSkillBlock`; skill -> `[evalSkillBlock(skill)]` regardless of `enabled` (A-C).
7. Insert the run (status `running`, snapshot of cases `{ id, revision, name, input_diff, pr_meta, expectations }`, config, `agent_version` = (host) agent version, `skill_version`, `host_agent_id`, `owner_name`, `dataset_version`, totals = cases x trials); log `'eval: run started'` with ids and counts; start `executor.execute` without awaiting (`.catch` -> log + `finishRun` failed); answer 202.

Cancel: run of another workspace -> 404; repo `cancelRun(runId)` = `UPDATE … WHERE status='running'` setting `cancelled`, `finished_at`, metrics null, cost and case counts from the stored results; 0 rows -> 409 `eval_run_not_running`, run unchanged; else set the in-memory cancel flag read by `isCancelled`.
Run all agents: for each agent of the workspace, first matching reason: `disabled`, `no_cases`, `too_many_cases`, `running`, `llm_key_missing`; else `start` with 1 trial.
Reaper: `repo.failRunning('Interrupted by server restart')` (sets `failed`, error, `finished_at`).
Body schemas: `z.preprocess((b) => b ?? {}, EvalRunStart)` (and for cancel / all-agents bodies).

- [ ] Write `eval-run-service.test.ts` (in-memory repo, gated fake LLM): AC-27 (trials 2, 4 cases -> running, total 8), AC-28 (snapshot equals cases and config), AC-33, AC-34 (51), AC-35 (second start while the first waits -> 409, also through the DB row), AC-36 (no key -> 422, no row), AC-41 (scope, total 1), AC-62 (five agents -> 1 started, 4 reasons, 1 row), AC-75 (skill run: one skill block, host prompt, `skill_version`, host id and version stored), AC-86, AC-87 (cancelled run: metrics null, cost of the scored trial), reaper.
- [ ] Write `eval-runs-routes.it.test.ts` (mock LLM via `overrides.llm`): AC-27 response shape, AC-32 (`trials: 4` -> 422), AC-31 (counts of `agent_runs`, `reviews`, `findings` unchanged after a finished run), AC-39 (insert a `running` row, `buildApp` -> `failed`, "Interrupted by server restart").
- [ ] Implement. Run both tests -> pass; `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` -> 0 new.

### Task 7: Run history, single run, compare, dashboard
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns` · **Covers:** AC-23, AC-26 (single-case source), AC-42, AC-44 (compare), AC-63, AC-67, AC-87 - AC-89, AC-91, NFR-3
**Files:**
- Create: `server/src/modules/eval/read-service.ts`
- Modify: `ports.ts`, `repository.ts`, `schemas.ts`, `routes.ts`, `test/helpers/eval-memory-repo.ts`
- Test: `test/eval-read-service.test.ts`, `test/eval-reads.it.test.ts`
**Consumes:** Tasks 2-6.
**Produces:** `GET /eval-runs?owner_kind&owner_id&since` (full runs of every status, newest first, without `system_prompt` / `results`), `GET /eval-runs/:id` (with `system_prompt` and `results` from the snapshot names and expectations), `GET /eval-runs/compare?a&b`, `GET /eval/dashboard`.

- List and dashboard read `scope = 'full'` only (AC-42); dashboard: every agent of the workspace with `cases_total`, `last_run` and `spark` per A-P, `recent_runs` = latest 20 full runs of agents of the workspace (AC-63). Queries use the Task 2 indexes; no per-agent N+1 beyond one query per list.
- Compare: either run missing in the workspace -> 404; owners differ or either is not `done` (cancelled included, AC-87) -> 422 `not_comparable`; order by `started_at`; `compareRuns` over stored results; no LLM.

- [ ] Write `eval-read-service.test.ts`: AC-88 (shared 7, metrics equal to scoring those 7), AC-89, AC-91, AC-87 (cancelled -> 422), compare with an `llm` dep that throws -> no call (AC-44).
- [ ] Write `eval-reads.it.test.ts`: AC-42 (a full and a single-case run -> only the full in list and dashboard), AC-63 (25 runs -> 20, newest first), AC-67 (fields on every item), AC-23 (run, delete a case, read the run -> result holds it by name), AC-26 (a single-case run updates `last_result`), `since` filter.
- [ ] Implement. Run both tests -> pass.

### Task 8: Promote an agent version
**Module:** `server/` (legacy `agents`) · **Skills:** `onion-architecture`, `drizzle-orm-patterns` · **Covers:** AC-72, AC-73
**Files:**
- Create: `server/src/modules/agents/ports.ts` (`PromoteDeps = { agentsRepo: { promoteVersion(workspaceId: string, agentId: string, version: number): Promise<'agent_missing' | 'version_missing' | 'promoted'> } }`), `server/src/modules/agents/promote.ts` (`promoteAgentVersion(deps, workspaceId, agentId, version)`; not promoted -> `NotFoundError('Agent version not found')`)
- Modify: `agents/repository.ts` (method `promoteVersion`), `agents/service.ts` (`promote` passes `this.container`, then returns `this.get(...)`), `agents/routes.ts` (`POST /agents/:id/versions/:version/promote`, `VersionParams`, bodiless)
- Test: `test/agents-promote.it.test.ts`
**Consumes:** `agent_versions.config_json` shape (`agents/repository.ts:159-168`).
**Produces:** `POST /agents/:id/versions/:version/promote` -> 200 `Agent`, 404.

- [ ] Write the it-test: agent at v8, promote v6 -> v9 with v6's prompt, model, strategy, gate, repo-intel, a new `agent_versions` row 9, skill links unchanged (AC-72); promote v99 -> 404 and version unchanged (AC-73); a version whose config equals the current one -> still a new version (A-F); another workspace -> 404.
- [ ] Implement `promoteVersion` in one transaction: lock the agent row `.for('update')`, read version N, copy its config fields, `version + 1`, then the existing private `snapshotVersion(tx, row, next)`. Run the test -> pass.

### Task 9: `verify:l06` and the migration/route check
**Module:** `server/` · **Skills:** `security` · **Covers:** AC-76, AC-82 (and runs AC-77 - AC-81)
**Files:**
- Modify: `server/package.json` (`"verify:l06": "vitest run test/eval-scoring.test.ts test/eval-run-snapshot.test.ts test/eval-contracts-sync.test.ts test/eval-routes.it.test.ts"`)
- Create: `test/eval-routes.it.test.ts`
**Consumes:** Tasks 1-8.

- [ ] Write the it-test, gated by `dockerAvailable()` (skipped without Docker): `startPg()` migrates an empty database; `information_schema` holds the four eval tables and not the old `expected_output` column; `buildApp` with that db and an empty `MockSecretsProvider`, no `llm` override; then `GET /eval-cases` for a seeded agent -> 200, `GET /eval-runs` -> 200, `GET /eval/dashboard` -> 200, `GET /eval-runs/<random uuid>` -> 404, `POST /agents/<id>/eval-runs` without cases -> 422 `no_cases`.
- [ ] Run `pnpm verify:l06` -> exit 0; then `pnpm lint`, `pnpm typecheck` and `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` -> clean, 0 new violations.
