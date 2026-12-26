# Run analysis: how Multi-Agent Review was built (SPEC-05)

Date: 2026-12-22. Base: `698b197`, branch `feat/multi-agent-review`, everything uncommitted. Sources: the session logs of Claude
Code (`message.usage`, counted once per `message.id`), `git diff --numstat 698b197` plus the untracked files, and the outputs
of the checks.

## Tokens and cost per role
Prices per million tokens on 2026-12-22 (input / output / cache read / 5-minute write / 1-hour write): Opus 5.6 $4 / $20 / $0.20
/ $5 / $8; Sonnet 5.6 $2 / $10 / $0.10 / $2.50 / $4. The cost is what the API would charge for these tokens, not a bill.
Session `0ef5dc1b` wrote the spec and the plan, session `6446f3ee` built the feature.

Recounted on 2026-12-23, after both sessions had ended. The first count ($52.12) stopped shortly before the end of the build
session and left out the calls that compact a full context: they are not in the transcripts, but in
`<session>/subagents/model-calls/calls.jsonl.record`.

| Role | Task | Model | Answers | Input | Output | Cache read | Cache write | Cost |
|---|---|---|---|---|---|---|---|---|
| main 0ef5dc1b |  | claude-opus-5-6 | 68 | 142 | 75,693 | 15,146,502 | 576,020 | $9.15 |
| implementation-planner | Plan SPEC-05 multi-agent review | claude-opus-5-6 | 28 | 58 | 181,622 | 4,754,592 | 856,379 | $8.87 |
| spec-creator | Spec for multi-agent review | claude-opus-5-6 | 46 | 106 | 161,292 | 8,203,807 | 1,584,524 | $12.79 |
| main 6446f3ee |  | claude-opus-5-6 | 97 | 200 | 97,784 | 20,401,745 | 534,984 | $10.32 |
| implementer | Wave 3 lane A: tasks 14-17 | claude-sonnet-5-6 | 22 | 46 | 89,503 | 3,132,149 | 243,761 | $1.82 |
| implementer | Wave 2 lane B: tasks 9-13 | claude-sonnet-5-6 | 33 | 68 | 89,660 | 4,634,923 | 218,804 | $1.91 |
| plan-verifier | Verify the change against plan and spec | claude-sonnet-5-6 | 32 | 70 | 65,486 | 5,573,189 | 425,869 | $2.28 |
| architecture-reviewer | Architecture review of the change | claude-sonnet-5-6 | 20 | 44 | 27,796 | 2,853,918 | 447,949 | $1.68 |
| implementer | Wave 1 lane A: tasks 1-4 | claude-sonnet-5-6 | 32 | 66 | 47,233 | 3,181,408 | 146,168 | $1.16 |
| implementer | Fix mode: client findings | claude-sonnet-5-6 | 6 | 12 | 6,149 | 185,280 | 54,439 | $0.22 |
| implementer | Fix mode: server findings | claude-sonnet-5-6 | 10 | 22 | 15,558 | 674,319 | 97,800 | $0.47 |
| implementer | Wave 2 lane A: tasks 5-8 | claude-sonnet-5-6 | 22 | 46 | 90,562 | 3,152,858 | 240,536 | $1.82 |
| context compaction | 8 calls: spec and plan 4 ($1.09), main session of the build 2 ($0.39), `plan-verifier` 2 ($1.14) | both | 8 | 81,042 | 63,393 | 2,050,307 | 351,969 | $2.62 |
| total | | | 424 | 81,922 | 1,011,731 | 73,944,997 | 5,779,202 | $55.09 |

By stage, compaction included: spec and plan $31.90 (58 %), main session of the build $10.71 (19 %), implementers with both fixes
$7.39 (13 %), the two reviewers $5.10 (9 %).

Not in the total, because the logs hold no usage for them: 5 short recap calls and 1 aborted compaction. The real cost is
therefore slightly higher. The reviews that the feature itself ran while it was being checked cost at least $0.0643 on
OpenRouter: 46 agent runs, of which 28 have a stored cost; the others were cancelled or failed.

## Time
| Step | Agent time |
|---|---|
| Wave 1: tasks 1-4 | 15 min 3 s |
| Wave 2: tasks 5-8 and 9-13, at the same time | 20 min 1 s and 20 min 36 s |
| Wave 3: tasks 14-17 | 13 min 4 s |
| `plan-verifier` and `architecture-reviewer`, at the same time | 7 min 41 s and 3 min 15 s |
| Fix round: client, then server | 1 min 50 s and 2 min 39 s |
| Re-check by `plan-verifier` and `architecture-reviewer`, at the same time | 1 min 50 s and 34 s |

The build session ran from 22:12 to 23:45 local time. Between the agents the main session ran the checks, looked at the app
in the browser and measured (`measurement.md`).

## Findings per check
| Check | Result | Findings |
|---|---|---|
| `run-checks.mjs`, server and client, after wave 3 | pass: 1,114 server and 887 client tests; 8 known failures on Windows | 0 |
| Server integration tests after wave 3 | 43 files, 268 tests passed, 0 skipped | 0 |
| `./scripts/e2e.sh` | 5 of 7 flows passed | 2, both in the flow files: 04 and 05 click a PR before the list has loaded. With one added wait, in a copy, 7 of 7 pass. Not changed: `e2e/` is outside the plan |
| `plan-verifier` | 409 Met, 5 Not met, 19 Not verifiable | 5 missing test assertions: T6.2b, T7.1b, T7.1c, T8.1b, T15.1b. No behaviour contradicted a criterion |
| `architecture-reviewer` | no blocking issues | 2 minor: port interfaces in a use-case file (F1), route schemas importing types from services (F2) |
| Browser | every look of the plan's table done | 1 minor: cells of a wrapped disagreement card were not equally wide (UI-1) |
| Reading the code after a reviewer's note | - | 1 minor, open: see below |

The only fix round closed all 5 missing assertions, F1, F2 and UI-1. All five new assertions passed at once, so none of them uncovered
a defect.

**After the fixes**
| Check, on one tree | Result |
|---|---|
| `run-checks.mjs --pkg server --it` | `RESULT: PASS`: 1,114 unit tests (8 known failures), 272 integration tests, types, lint, layers, `vendor/shared` sync |
| `run-checks.mjs --pkg client` | `RESULT: PASS`: 887 tests, types, lint |
| `plan-verifier`, re-check | 416 Met, 0 Not met, 17 Not verifiable: commands and live looks that the plan gives to the main session |
| `architecture-reviewer`, re-check | F1 and F2 closed; 1 new minor (F3) |

The two commands ran at the same time in place of one `run-checks.mjs --it`, which had run out of memory earlier.

**Open**
- F3, minor, caused by the fix of F1: `reviews/ports.ts` takes two types from concrete platform files (`run-logger.ts`, `sse.ts`);
  the module table of the onion skill allows only `platform/ports.ts`. Type-only imports, nothing breaks.
- S-1, minor: if the row of a running agent run is deleted and then Stop is pressed, the run in the background is not told to
  stop, because the coordinator finds no row to close. It goes on until its answer or the deadline.
- The caption of the live log on the PR page reads "Live log of 4 of 8 agents", while the kit's status next to it says "Running ·
  4 agent(s)": it counts the connected logs only.

## Changed lines by category
Against `698b197`, untracked files included. A file that moved is counted once, with only the lines that differ from the old one.

| Category | Files | New | Deleted | Moved | Lines added | Lines removed |
|---|---|---|---|---|---|---|
| migration (generated) | 3 | 2 | 0 | 0 | 4,735 | 0 |
| client production | 107 | 56 | 4 | 31 | 3,321 | 212 |
| server tests | 11 | 11 | 0 | 0 | 2,152 | 0 |
| client tests | 27 | 19 | 1 | 3 | 2,109 | 72 |
| server production | 23 | 12 | 0 | 0 | 1,931 | 86 |
| specs, plan, records | 6 | 6 | 0 | 0 | 1,758 | 0 |
| contracts (two copies) | 4 | 0 | 0 | 0 | 196 | 52 |
| client texts | 3 | 1 | 0 | 0 | 153 | 46 |
| `INSIGHTS.md` | 2 | 0 | 0 | 0 | 28 | 0 |
| **total** | 186 | 107 | 5 | 34 | 16,383 | 468 |

The migration is generated: 6 SQL statements, the rest is drizzle's snapshot of the whole schema. `INSIGHTS.md` files were changed by
the owner before the build and by the closing notes of the build session.

## Purpose of each file
`R` = `client/src/app/repos/[repoId]`, `PR` = `R/pulls/[number]`, `M` = `R/multi-agent`. An `index.ts` only re-exports its component
and a `styles.ts` holds its styles; they are not listed one by one.

### Contracts and database
| File | Purpose |
|---|---|
| `server/src/vendor/shared/contracts/observability.ts`, `client/…` (same change) | the contract of a multi-agent run: columns, findings, locations, totals, estimates, list entries, start request |
| `server/src/vendor/shared/contracts/trace.ts`, `client/…` (same change) | a run summary names its multi-agent run |
| `server/src/db/schema/runs.ts` | `agent_runs` refers to its multi-agent run and keeps the agent's name; `multi_agent_runs` keeps the reviewed commit |
| `server/src/db/migrations/0021_friendly_captain_flint.sql`, `meta/0021_snapshot.json`, `meta/_journal.json` | the generated migration for these three columns, the foreign key and the two indexes |

### Server: module `multi-agent` (new)
| File | Purpose |
|---|---|
| `domain/compare.ts` | which findings describe one problem, where agents looked, where they disagree |
| `domain/estimate.ts` | expected duration and cost of an agent, from its latest runs |
| `domain/totals.ts` | status and totals of a run, from its agent runs |
| `domain/view.ts` | stored rows in, the readable run out |
| `ports.ts` | what the service needs: repository and run execution |
| `service.ts` | start, read, list and estimate |
| `repository.ts` | the database side, with the start in one transaction that holds the PR row |
| `schemas.ts`, `routes.ts` | HTTP: `POST /pulls/:id/multi-agent-run`, `GET /multi-agent-runs/:id`, `GET /repos/:id/multi-agent-runs`, `GET /agents/run-estimates` |

### Server: changed or added around it
| File | Purpose of the change |
|---|---|
| `modules/reviews/multi-run.ts` (new) | the parallel run: one shared preparation, all agents at once, one deadline, Stop |
| `modules/reviews/run-executor.ts` | preparation and one agent's review split, so that both the old sequential and the new parallel start use them |
| `modules/reviews/learn-service.ts`, `repository/learning.repo.ts` (new) | Learn: keep a finding's texts as a learning of the repository |
| `modules/reviews/{domain,ports,schemas,routes}.ts` | types and ports of the two above; `POST /findings/:id/learn` |
| `modules/reviews/{service,repository}.ts`, `repository/run.repo.ts` | Stop of a multi-agent run goes to its coordinator; a run is closed only once; the agent's name and the link to the multi-agent run |
| `container.ts`, `modules/index.ts` | wiring and registration |

### Client: new screens
| File | Purpose |
|---|---|
| `M/page.tsx`, `M/_components/MultiAgentEntry` | what the sidebar item opens: the newest run, or Configure run |
| `M/new/page.tsx`, `M/new/_components/ConfigureRunView` (with `AgentRows.tsx`) | choose a PR and agents, start a run |
| `M/new/_components/PrSelect` (with `helpers.ts`) | a searchable PR field that works from the keyboard |
| `M/new/_components/PreviousRuns`, `M/_components/run-summary.ts` | earlier runs of the chosen PR; the texts of a listed run |
| `M/[id]/page.tsx`, `M/[id]/_components/MultiRunView` (with `useStatusChanges.ts`) | the results page; its state lives in the address |
| `M/[id]/_components/RunHeader`, `RecentRuns` | title, PR, commit, totals, view switch; the newest runs |
| `M/[id]/_components/ColumnsView` (with `Elapsed.tsx`) | one column per agent, with the running time |
| `M/[id]/_components/TabsView` (with `ColumnFindingCard.tsx`) | one tab per agent, with the PR page's finding cards |
| `M/[id]/_components/Disagreements` (with `LocationCard.tsx`, `OriginalFinding.tsx`) | "Where agents disagree" and the original findings |
| `M/[id]/_components/SeverityWord.tsx`, `M/[id]/constants.ts`, `M/[id]/helpers.ts` | severity as icon and word; agent colours; pure helpers |
| `PR/_components/AgentPicker` | the "Run Review" button: check agents, see the estimate, start |
| `R/_components/AgentSelection` (`useAgentSelection.ts`, `helpers.ts`, `SelectionTotals.tsx`, `StartError.tsx`) | the agent choice shared by the picker and Configure run |
| `R/_components/Popover` | a panel under its button, with Escape and focus handling |
| `lib/hooks/multi-agent.ts`, `lib/format-run.ts` | requests; durations and costs as text |
| `messages/en/multiAgent.json` | the texts of these screens |

### Client: changed, moved, deleted
| File | Purpose of the change |
|---|---|
| `R/_components/FindingCard`, `CaseFromFindingDialog`, `RunTraceDrawer`, `pr-context.tsx` | moved from the PR page, now used by two routes; `FindingCard` got Learn |
| `R/_components/finding-format.ts` (new), `PR/helpers.ts`, `PR/constants.ts` | shared formatting moved out of the PR route; the limit of 4 live logs |
| `PR/_components/FindingsTab` | at most 4 live logs, with a caption |
| `PR/_components/RunHistory` | link from a run to its multi-agent run |
| `PR/_components/PrDetailHeader`, `PrDetailView` | the picker in place of the dropdown |
| `PR/_components/{BlastRadiusCard,DiffTab,FindingsPanel,RunStatus}`, `RunHistory/RunFindings.tsx` | import paths only |
| `PR/_components/RunReviewDropdown` | deleted: replaced by `AgentPicker` |
| `lib/hooks/reviews.ts`, `lib/hooks/query-keys.ts`, `lib/providers.tsx`, `lib/github-urls.ts` | refresh of multi-agent runs, keys, errors shown in place, commit address |
| `vendor/ui/nav.ts` | one sidebar item |
| `messages/en/prReview.json`, `messages/en/runs.json` | texts added for the PR page; unused ones removed |

### Tests
| File | Covers |
|---|---|
| `server/test/multi-agent-{compare,estimate,totals,contracts}.test.ts` | the pure rules and the contract |
| `server/test/multi-agent-start.it.test.ts`, `multi-run.test.ts` | start, conflicts, parallel run, deadline, Stop |
| `server/test/multi-agent-read.it.test.ts`, `multi-agent-estimates.it.test.ts` | the results, the list, the estimates |
| `server/test/reviews-learn.it.test.ts`, `reviews-attribution.it.test.ts`, `multi-agent-rate-limit.test.ts` | Learn; which agent a finding belongs to; the limit of starts |
| `client/**/*.test.ts(x)` next to the listed components, `M/[id]/_components/test-fixtures.ts` | each new screen and helper; the shared test data |

### Records
`spec.md`, `ui.md`, `plan.md`, `plan-client.md`: what was asked for and planned. `measurement.md`: one agent against three.
`run-analysis.md`: this file.
