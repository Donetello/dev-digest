# Eval Pipeline Implementation Plan

**Goal:** a user turns decided findings or hand-written diffs into eval cases, runs an agent (or a skill through a host agent) on its frozen case set, reads code-computed recall, precision, grounding pass rate and invalid citations, compares runs, promotes a version, and `cd server && pnpm verify:l06` proves it without a model.
**Spec:** `specs/2026-12-19-eval-pipeline/spec.md` (SPEC-04, approved with amendments 1-6), screens: `ui.md` next to it (sections 1-9 binding)
**Execution mode:** multi-agent (chosen by the owner, 2026-12-19)
**Plan files:** this file is the entry point: common sections, Execution, Task 1, Verification. `plan-server.md` holds Tasks 2-9, `plan-client.md` holds Tasks 10-17; both are governed by the common sections, Execution and Verification of this file (split chosen by the owner, 2026-12-19).
**Architecture:** A new onion module `server/src/modules/eval/` owns cases, dataset counters, runs and per-case-trial results in four new tables (owner = `agent_id` / `skill_id` FK columns with `ON DELETE CASCADE`). A run stores a snapshot of its cases and of the agent config, then runs in the API process: one `reviewPullRequest` (reviewer-core, unchanged) per case and trial under a 180 s deadline, scored by pure domain code. Promote is a new use case in the legacy `agents` module. The client reaches everything through `lib/hooks/eval.ts`; UI used by several routes lives in `client/src/components/eval/`, the dashboards in the new route `client/src/app/eval/`.

**Assumptions** (A-L shown to the owner in the question round, not objected, 2026-12-19; M-P are small technical gaps closed while writing the plan)
- A. Old `eval_cases` / `eval_runs` (no rows, `server/src/db/seed.ts:26`) are replaced by two generated migrations: first the schema without them, then the new tables, so drizzle-kit never asks "created or renamed?". The owner runs `pnpm db:migrate` after the merge.
- B. A run executes in the API process (not `JobRunner`: 120 s job limit). Cancel flags and the "running here" set live in memory in the run service; at start a reaper next to `reapStaleRuns` in `server/src/app.ts` fails `running` eval runs with "Interrupted by server restart".
- C. An agent run reads the agent's enabled links to enabled skills once at start (the product rule of `activeSkills`); they are not snapshotted. A skill run sends this skill's block as the only skill even if the skill is disabled.
- D. Every case has a `revision` that grows with each content change; each stored result keeps the revision it ran on; "stale" = they differ.
- E. Any running run of an owner (full or single-case) blocks a new start with 409. `no_cases` and `too_many_cases` (AC-33, AC-34) apply to full runs; a single-case run needs only its case (404 if it is not the owner's).
- F. Promote always creates a new version, even when version N's config equals the current one.
- G. AC-66 thresholds and every delta use values rounded to whole percents; "up" = +1 point or more.
- H. The client polls a running run every 2 s.
- I. `verify:l06` = `test/eval-scoring.test.ts`, `test/eval-run-snapshot.test.ts`, `test/eval-contracts-sync.test.ts`, `test/eval-routes.it.test.ts` (the last skipped without Docker).
- J. `client/src/app/agents/helpers.test.ts:8` changes: `evals` becomes a real tab (NFR-8).
- K. NFR-9 (sensitivity), NFR-10 (8 curated cases) and the demo video are owner demonstrations in Verification, not tasks.
- L. The uncommitted `server/INSIGHTS.md` and the spec folder are not touched, moved or committed by anybody.
- M. `source.available`: kind `finding` -> `source_finding_id IS NOT NULL` (FK `ON DELETE SET NULL`); kind `manual` -> `true`.
- N. The server gives a uuid to every expectation saved without `id` and keeps given ids.
- O. `last_result` of a case comes from the newest finished run (any status, full or single-case) holding a result of it: status by AC-55 over its trials in that run, `got` = grounded findings of its latest trial, `duration_ms` and `cost_usd` summed over its trials (cost null if any is null), `error` = first trial error.
- P. Dashboard `last_run` = latest `done` full run; `spark` = last 10 `done` full runs, oldest first.

## Requirements
Text of the criteria: `spec.md`; edge cases EC-1 - EC-43 are covered through the criteria they name. Test names without `.test.ts(x)`; full paths in the tasks.

| ID | Tasks | Tests |
|---|---|---|
| AC-1 - AC-5 | 14 | `FindingCard`, `CaseFromFindingDialog` + demonstration |
| AC-6 - AC-10, AC-12, AC-13 | 4 | `eval-cases-service`, `eval-cases-routes.it` |
| AC-11, AC-14, AC-83 | 2, 4 | `eval-schema.it`, `eval-cases-routes.it` |
| AC-15, AC-16, AC-21, AC-24, AC-25, AC-26 (client) | 11 | `CaseEditor` + demonstration |
| AC-17 - AC-20, AC-84 | 3, 4 | `eval-domain`, `eval-cases-service`, `eval-cases-routes.it` |
| AC-22, AC-23, AC-26 (server) | 4, 7 | `eval-cases-service`, `eval-reads.it` |
| AC-27, AC-28, AC-32 - AC-36, AC-39, AC-41, AC-62 (server), AC-86 | 6 | `eval-run-service`, `eval-runs-routes.it` |
| AC-29, AC-30, AC-31, AC-37, AC-38, AC-40, AC-57, AC-75, AC-80, AC-85 | 5, 6 | `eval-run-snapshot`, `eval-run-service`, `eval-runs-routes.it` |
| AC-42, AC-63, AC-67, AC-87 - AC-89, AC-91 | 6, 7 | `eval-read-service`, `eval-reads.it` |
| AC-43, AC-93, AC-94 | 10, 12 | `helpers` (components/eval), `RunEvalDialog` |
| AC-95, AC-96 | 12, 13 | `RunEvalDialog`, `EvalsPanel` |
| AC-44 - AC-56, AC-77 - AC-79 | 3, 5, 7 | `eval-scoring`, `eval-read-service` |
| AC-58 - AC-60, AC-74 | 12, 13 | `MetricCards`, `EvalsPanel`, `AgentEditor`, `SkillDetail` + demonstration |
| AC-61, AC-62 (client), AC-63 (client) | 15 | `EvalDashboardView` + demonstration |
| AC-64 - AC-66, AC-68 | 16 | `AgentEvalView`, `MetricTrend`, `RecentRunsTable`, `helpers` of the route |
| AC-69 - AC-71, AC-90, AC-91 (client), AC-72/73 (client) | 17 | `CompareModal` + demonstration |
| AC-72, AC-73 | 8 | `agents-promote.it` |
| AC-76, AC-82 | 9 | `eval-routes.it` + demonstration |
| AC-81 | 1 | `eval-contracts-sync`, `check-shared-sync` |
| AC-92 | 11, 14 | `DiffPreview`, `CaseFromFindingDialog` |
| NFR-1, NFR-4 | 5 | `eval-run-snapshot` |
| NFR-2 | 1, 4, 11 | `contracts`, `eval-cases-routes.it`, `CaseEditor` |
| NFR-3 | 2, 7 | indexes + demonstration |
| NFR-5, NFR-7 | 5, 6 | `eval-run-snapshot` (log lines) + inspection |
| NFR-6 | 11 - 17 | component tests (roles, focus, Escape) + demonstration |
| NFR-8 | 1, 13 | full checks + inspection |
| NFR-9, NFR-10 | - | owner demonstrations |

## Decisions
The owner, 2026-12-19:
- Q1 contracts -> new `contracts/eval.ts`, byte-identical in both copies and outside the baseline; the old eval types are deleted from `eval-ci.ts` and `knowledge.ts` in both copies; the AC-81 test compares `contracts/eval.ts`.
- Q2 Run all agents -> skip with `too_many_cases` / `llm_key_missing` (spec amendment 1).
- Q3 skill single-case host -> host of the skill's latest full run; none or deleted -> dialog with host selector, no trials (amendment 2, AC-95, AC-96).
- Q4 errored trial cost -> null, run cost null (amendment 3). Q5 one finding on a `must_find` and a `must_not_flag` -> TP and violation (amendment 4). Q6 hunk lines incl. context, as grounding indexes them (amendment 5).
- Rec-1 owner as `agent_id` / `skill_id` FK columns with CASCADE + CHECK exactly one; `source_finding_id` FK SET NULL -> accepted.
- Rec-2 no change to `reviewer-core` -> accepted. Rec-3 180 s per case trial -> accepted, in the spec (amendment 6).
- Rec-4 (move `formatSkillBlock` / `taskLine` / `lineDiff` to shared places) and Rec-5 (one shared accessible dialog) -> **not accepted**. Consequence: the eval module keeps its own copies of the skill block, the task line and the patch assembly (it may not import `reviews/**`); the Compare route keeps its own line diff; each dialog implements NFR-6 itself.
- Execution -> multi-agent, plan split into `plan.md` + `plan-server.md` + `plan-client.md`; assumptions A-L accepted.

## Modules affected
| Module | What changes |
|---|---|
| `*/src/vendor/shared` | new `contracts/eval.ts`; old eval types removed from `contracts/eval-ci.ts`, `contracts/knowledge.ts`; `index.ts` exports the new file |
| `server/` | new module `modules/eval/`; `db/schema/eval.ts` + 2 generated migrations; `agents` (Promote); `container.ts`, `modules/index.ts`, `app.ts`; `package.json` (`verify:l06`) |
| `client/` | `lib/hooks/eval.ts`, `query-keys.ts`, `lib/toast.tsx`; `components/eval/**`; FindingCard and a dialog in the PR route; Evals tabs of agent and skill; new route `app/eval/**`; `vendor/ui/nav.ts` (one line); `eslint.config.mjs` (`ROUTES`); `messages/en/eval.json` |
| `scripts/` | `shared-sync-baseline.json` (regenerated) |

## Skills the implementer will apply
| Skill | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| `onion-architecture` | `server/src/modules/eval/**`, `server/src/modules/agents/{ports,promote}.ts`, `container.ts`, `app.ts` | 1. `modules/eval` is a full onion module: pure rules in `domain/*.ts` (no `platform/` import: the service parses diffs with `platform/diff-parser.ts` and passes `UnifiedDiff` in), services depend only on `EvalDeps` from `ports.ts`, only `repository.ts` touches Drizzle and reads the foreign tables itself, only `container.ts` does `new EvalRepository`; it never imports `reviews/**`, `agents/**` or `skills/**`. 2. Promote is a new file `agents/promote.ts` with narrow deps in a new `agents/ports.ts`; the legacy `AgentsService` passes `this.container`. | yes (server lane) |
| `drizzle-orm-patterns` | `server/src/db/schema/eval.ts`, `server/src/modules/eval/repository.ts`, `agents/repository.ts` | 3. Writes that belong together (case + dataset counter; result + progress; run status + metrics) go in one `db.transaction`; a status change is an `UPDATE ... WHERE status = 'running'` whose row count says whether it applied. | no |
| `postgresql-table-design` | `server/src/db/schema/eval.ts` | 4. Owner = two nullable FK columns with `CHECK (num_nonnulls(agent_id, skill_id) = 1)`; every FK column gets an index; name uniqueness per owner is a unique index on `lower(name)` per FK column. | no |
| `fastify-best-practices`, `zod` | `server/src/modules/eval/{routes,schemas}.ts`, `agents/routes.ts`, `*/vendor/shared/contracts/eval.ts` | 5. Every route declares params, query, body and response with schemas built on `contracts/eval.ts`; a POST without a body uses `z.preprocess((b) => b ?? {}, Schema)`; errors are `AppError(code, message, status, details)` with the codes of the spec. | no |
| `security` | all changed files | 6. No diff, PR description, prompt, expectation or model output in any log line (ids, counts, status, error code only); untrusted text is rendered as plain text, never HTML or Markdown. | no |
| `frontend-ui-architecture` | `client/src/**` | 7. UI used by two or more routes lives in `client/src/components/eval/<Name>/`, route-only parts in `app/<route>/_components/<Name>/`; data only through `lib/hooks/eval.ts`, query keys only in `lib/hooks/query-keys.ts`; `eval` is added to `ROUTES` in `client/eslint.config.mjs`. | yes (client lane) |
| `react-best-practices`, `next-best-practices` | `client/src/**/*.tsx` | 8. Derived values (deltas, banner, estimate, stale, shared-case lines) are pure helper functions called during render, each with its unit test; no effect + state for them. 9. `page.tsx` files stay thin server components; `"use client"` sits on the view component. | no |
| `react-testing-library` | `client/src/**/*.test.tsx` | 10. Tests use `fireEvent` and a mocked `fetch` (`userEvent` and MSW are not installed), wrap the tree in `NextIntlClientProvider` with every namespace it reads, and query by role and accessible name. | no |

`typescript-expert` reviews type-heavy lines later; no rule of its own here.

## INSIGHTS applied
- `INSIGHTS.md` - «`vendor/shared` — це дві фізичні копії» -> Task 1 edits both copies with identical text and compares them (diff + `check-shared-sync`).
- `INSIGHTS.md` - «`/pr-self-review` гарантовано дає `BLOCKED`, якщо змінено `nav.ts`» -> only one line of `client/src/vendor/ui/nav.ts` changes (`sidebar-menu` routing exception); `Sidebar.tsx` is never touched.
- `INSIGHTS.md` - «Seeded demo-PR `acme/payments-api#482` має порожній diff» -> demonstrations use `Donetello/pomrok#3`; `#482` is the live `no_diff` example.
- `server/INSIGHTS.md` - «`agents.version` не змінюється від зміни скілів» -> known limitation (EC-22); nothing to build.
- `server/INSIGHTS.md` - «Знахідки, відкинуті grounding gate, ніде не зберігаються» -> results take `dropped` from `ReviewOutcome` during the trial (Task 5).
- `server/INSIGHTS.md` - «Звичайне рев'ю не має дедлайну на тіло відповіді OpenRouter» -> the 180 s per-trial deadline (Task 5).
- `server/INSIGHTS.md` - «`running` означає «живий у цьому процесі»», «Перевірка скасування … перед «видалити й записати»» -> reaper at start; cancel is checked before a result is written and the write is conditional on `running` (Tasks 5, 6).
- `server/INSIGHTS.md` - «`pr_files` пише лише `GET /pulls/:id`» -> `no_diff` text tells the user to open the PR page (Tasks 4, 14).
- `server/INSIGHTS.md` - «POST без тіла не проходить `schema.default({})`» -> rule 5.
- `server/INSIGHTS.md` - «8 серверних unit-тестів падають на Windows» and «повний `vitest run` … skipped» -> known failures are set apart by `run-checks`; it-tests of a task run with `--no-file-parallelism`.
- `client/INSIGHTS.md` - «`useTranslations` ламає тести без провайдера», «`MutationCache.onError` тостить …», «Кнопка, що стає `disabled` … губить фокус», «UI-кит … не проходить WCAG AA» -> rule 10; field-error mutations carry `INLINE_ERROR_META`; busy buttons use `aria-disabled`; text colours `--text-secondary` or stronger, never `--text-muted` or light-theme `--warn` for text; `Modal` has no Escape: each dialog adds it (pattern `client/src/components/project-context/DocumentPreview/DocumentPreview.tsx:40-70`).

## Global Constraints
- Do not touch: `server/src/db/migrations/**` (only generated by `pnpm db:generate`), `server/src/vendor/**` except `shared`, `client/src/vendor/ui/**` except the one line in `nav.ts`, `reviewer-core/**`, `scripts/check-shared-sync.mjs`, `known-violations.json`, `depcruise.onion.cjs`, `scripts/known-test-failures.json`.
- `*/src/vendor/shared/**` changes only in Task 1 and identically in both copies.
- Server lint forbids a module importing a sibling module or `adapters/`; check: `node .claude/skills/onion-architecture/scripts/check-layers.mjs` reports 0 new violations.
- Every visible text goes through `client/messages/en/eval.json` (or the namespace the component already uses); JSON stays as Git checks it out.
- No secrets in code, tests, fixtures or the database; tests use fake LLM providers only.
- Windows + Git Bash: commands below work there; paths in tests are built with `fileURLToPath` / `path.join`, never with `/`-strings.
- No commits, pushes or pull requests - the owner does those.

## Execution
| Wave | Lane | Tasks (at most 5) | Files only this lane changes | Starts when |
|---|---|---|---|---|
| 1 | A | 1 | `*/src/vendor/shared/**`, `server/test/contracts.test.ts`, `server/test/eval-contracts-sync.test.ts`, `scripts/shared-sync-baseline.json` | - |
| 2 | A | 2, 3, 4, 5, 6 (`plan-server.md`) | `server/**` | wave 1 is DONE and `node scripts/check-shared-sync.mjs` passes |
| 2 | B | 10, 11, 12, 13, 14 (`plan-client.md`) | `client/**` | wave 1 is DONE and `node scripts/check-shared-sync.mjs` passes |
| 3 | A | 7, 8, 9 (`plan-server.md`) | `server/**` | lane A of wave 2 is DONE |
| 3 | B | 15, 16, 17 (`plan-client.md`) | `client/**` | lane B of wave 2 is DONE |

Lanes A and B never share a file; client tests mock `fetch`, so lane B needs only the contracts of wave 1.

## Tasks

### Task 1: Eval contracts in both copies
**Module:** `*/src/vendor/shared` · **Skills:** `zod` · **Covers:** AC-81, NFR-2 (limits), NFR-8
**Files:**
- Create: `server/src/vendor/shared/contracts/eval.ts` and `client/src/vendor/shared/contracts/eval.ts` (same bytes)
- Modify (both copies): `index.ts` (add `export * from './contracts/eval.js';`, doc line), `contracts/eval-ci.ts` (delete `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard` and `EvalRun`, `EvalOwnerKind` from its import), `contracts/knowledge.ts` (delete `EvalPerTrace`, `EvalRun`, `EvalOwnerKind`, `EvalCase`)
- Modify: `server/test/contracts.test.ts` (old `EvalRun` fixture at lines 15, 203-222 -> fixtures of the new `EvalCase`, `EvalRun`, `EvalRunComparison`)
- Create: `server/test/eval-contracts-sync.test.ts`
- Generate: `scripts/shared-sync-baseline.json` via `node scripts/check-shared-sync.mjs --update-baseline`
**Consumes:** nothing.
**Produces** (all in `@devdigest/shared`; fields as in spec.md "Contracts", additions named here):
- `EVAL_LIMITS = { nameMax: 80, maxExpectations: 50, maxCasesPerRun: 50, minTrials: 1, maxTrials: 3 } as const`
- `EvalOwnerKind` `agent|skill`; `EvalExpectationKind`; `EvalExpectation` (id uuid); `EvalExpectationInput` (= expectation, `id` optional); `EvalPrMeta`; `EvalCaseSource`; `EvalCaseLastResult` (+ `error: string | null`); `EvalCase`; `EvalCaseList` `{ cases, dataset_version }`
- `EvalCaseCreate` `{ owner_kind, owner_id, name, input_diff (min 1), pr_meta, expectations (max 50, EvalExpectationInput), source_finding_id? }`; `EvalCaseUpdate` `{ name, input_diff, pr_meta, expectations }`
- `EvalCaseDraft` `{ finding_id, agent: { id, name }, repo, pr_number, pr_title, pr_description, input_diff, expectation: EvalExpectationInput, existing_cases: EvalCase[] }`
- `EvalResultFinding` `{ file, start_line, end_line, severity, category, title, matched_expectation_ids }`; `EvalDroppedFinding` `{ file, start_line, end_line, title, reason }`; `EvalTrialResult` `{ case_id, case_name, expectations, trial, status: passed|failed|error, error, grounded, dropped, found_expectation_ids, duration_ms, cost_usd }`
- `EvalRunStatus`, `EvalRunScope`, `EvalRun` (spec table + `case_id: uuid | null`; `system_prompt` and `results` optional)
- `EvalRunStart` `{ trials?: 1-3, case_id?: uuid }`; `SkillEvalRunStart` (+ `host_agent_id: uuid`); `EvalSkipReason` (`disabled|no_cases|running|too_many_cases|llm_key_missing`); `EvalRunAllResult`
- `EvalMetrics`; `EvalRunComparison`; `EvalDashboardAgent`; `EvalDashboard` (spec Routes table)
- `EvalErrorCode` enum of the 14 codes of the spec; `z.input` types `EvalRunStartBody`, `SkillEvalRunStartBody` for the client hooks.

- [ ] Write `eval-contracts-sync.test.ts`: reads both `contracts/eval.ts` (paths via `fileURLToPath(new URL(…, import.meta.url))`, CRLF normalized) and expects equal text; a second case changes one field name in a copy of the text and expects the comparison helper of the test to report a difference.
- [ ] Write `contracts.test.ts` cases: a valid `EvalCase` parses; a name of 81 chars, 51 expectations, `trials: 4`, `end_line < start_line` fail.
- [ ] Write `contracts/eval.ts` once and copy it byte-for-byte; make the deletions in both copies; no `.default()` in response schemas.
- [ ] `node scripts/check-shared-sync.mjs --update-baseline`, then `git diff scripts/shared-sync-baseline.json`: only the hashes of `contracts/eval-ci.ts` and `contracts/knowledge.ts` change, no file is added; then `node scripts/check-shared-sync.mjs` -> `in sync`.
- [ ] Run `pnpm exec vitest run test/contracts.test.ts test/eval-contracts-sync.test.ts` and `pnpm typecheck` in `server`, `pnpm typecheck` in `client` -> all pass.

## Verification
Run by the main session after the last pass.

| Command or look | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/run-checks.mjs --it` | root | yes | `RESULT: PASS` (the 8 known Windows failures listed apart) |
| `pnpm verify:l06` with no `~/.devdigest/secrets.json`, network off, Docker on (image `pgvector/pgvector:pg16` present) and then Docker off | `server` | both | exit 0; with Docker the it-test runs, without it is reported skipped (AC-76, AC-82) |
| `node scripts/check-shared-sync.mjs` | root | no | `in sync`, 4 known-diverged |
| `pnpm db:migrate` on the dev database, then `./scripts/dev.sh` | `server`, root | yes | two new migrations applied; API starts |
| AC-1, AC-5, AC-15, AC-92: on `Donetello/pomrok#3` accept one finding, dismiss one, leave one pending; open the dialog twice (new case, then "Add to existing") | browser | yes | matches `ui.md` sections 1, 2, 5 |
| AC-43, AC-58, AC-74: agent Evals tab with cases and runs, then with none; skill Evals tab; Run all evals | browser | yes | matches sections 3, 4, 9 |
| AC-61, AC-64, AC-69: `/eval` with three agents (one without cases); `/eval/<agentId>` with 5 runs over two dataset versions; compare a v6 and a v7 run | browser | yes | matches sections 6, 7, 8 |
| NFR-3: 50 cases and 200 full runs of one agent (inserted by the owner), cold cache | browser | yes | each page shows data within 2 s |
| NFR-5, NFR-7: run with a case holding `sk_live_TEST`, one failing case, then cancel another run; read the API log | terminal | yes | start/end/error lines only, no `sk_live_TEST`, no diff text |
| NFR-6: keyboard-only pass over every screen, light and dark theme, contrast of each text colour | browser | yes | focus visible, dialogs trap/Escape/return focus, no colour-only meaning |
| NFR-10 then NFR-9 (owner): 8+ curated cases from `Donetello/pomrok#3`; baseline, changed prompt, bad prompt, 3 trials each, two comparisons | browser | yes | thresholds of NFR-9 met |

## Out of scope
- Spec Non-goals: LLM-as-judge, full product pipeline in a run, skill snapshot, root `evals/` package, MCP tools, Learn / Reply to author / Stats / CI tabs, baseline flag, seeding cases, course artefacts.
- No change to `reviewer-core`, `mcp`, `e2e`; no e2e flow.

## Risks
- A run of 150 trials can take up to 7.5 h and spend money; the Run eval dialog shows the call count and estimate, Cancel stops further trials.
- An abandoned call after the 180 s deadline may still be billed; its cost is not recorded (the run cost becomes "—", EC-43).
- The eval copies of the skill block, task line and patch assembly can drift from `reviews/**`; Task 3 adds a parity test for the skill block and the hunk-line rule (against `groundFindings`).
- Two generated migrations depend on drizzle-kit not prompting; Task 2 generates the drop before the create and stops if a prompt appears.

## Open questions
None: all questions were answered by the owner on 2026-12-19.

## For reviewers
- **Architecture:** `modules/eval` reads foreign tables (`findings`, `reviews`, `pull_requests`, `repos`, `pr_files`, `agents`, `agent_skills`, `skills`) in its own repository instead of importing modules; the background executor in `run-executor.ts` gets everything through `EvalDeps`; Promote is the only change to `agents`; the reaper call in `app.ts`.
- **Security:** new inputs: pasted diffs and JSON expectations (1 MiB body limit, Zod, parsed never evaluated); untrusted diff, PR text and model findings rendered as plain text; diffs go to the LLM provider only through `reviewPullRequest` (`wrapUntrusted`); log lines without content (NFR-5); no new outbound calls besides the existing LLM provider; the case-from-finding draft is workspace-scoped.
