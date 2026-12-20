# Spec: Eval Pipeline - a regression set for reviewer agents
Spec ID: SPEC-04
Status: approved
Supersedes: none

## Problem and user
The user is the person who tunes DevDigest's reviewer agents: they change an agent's system prompt or model, or attach
or detach a skill, to make reviews better. Today nothing tells them whether a change helped. A change is judged by
re-running a PR and reading the findings by eye. Worse, the seeded demo PR `acme/payments-api#482` has an empty diff,
so every agent answers `approve`/100 on it (root `INSIGHTS.md`, "Seeded demo-PR ... has an empty diff"). The accept
and dismiss decisions on findings are already stored (`findings.accepted_at` / `dismissed_at`), and the code says they
are "the dataset later milestones build on" (`server/src/modules/reviews/findings.ts:6-9`). Nothing uses them, and the
tables `eval_cases` / `eval_runs` exist in `0000_init.sql` without a single reader or writer.

With this feature the user turns accepted and dismissed findings, or a hand-written diff, into eval cases that live in
Postgres. They run an agent on the frozen set of cases and get recall, precision, grounding (citation) pass rate and
the number of invalid citations. Code computes all of them, with no LLM involved. They then compare two runs side by
side: model, agent version, dataset version, cost, the system prompt diff and the cases whose result changed. A prompt
change is then measured, not guessed.

## Goals / Non-goals
**Goals**
- G-1. A user can build a curated case set per agent (and per skill) from accepted and dismissed findings and from
  hand-written diffs, and can review every case before it is stored.
- G-2. A user can run an agent (or a skill) on its frozen case set and get recall, precision, grounding pass rate and
  the invalid-citation count, computed by code with no LLM call.
- G-3. Every run records what it ran: agent version, provider, model, system prompt, dataset version, case snapshot,
  trial count, cost.
- G-4. A user can see the run history and trends of every agent, compare two runs, and promote the configuration of a
  version.
- G-5. A developer can prove, without a model or a network, that the pipeline works: `cd server && pnpm verify:l06`.

**Non-goals**
- LLM-as-judge or any semantic match - the basic match is mechanical (file + line range). A later "explanation quality"
  score would be a separate metric, never part of recall - owner's assignment.
- Reproducing the full product review - an eval run reviews the case diff only, with no PR intent, project context,
  repo-intel or memory (owner's decision, 2026-12-19). Eval numbers therefore measure the prompt, model and skills on a
  diff, not the whole pipeline.
- Snapshotting the agent's skill set in a run - the configuration of a run is identified by `agent.version` only
  (owner's decision, 2026-12-19). Attaching or detaching a skill does not change `agent.version` today
  (`server/src/modules/agents/service.ts:137-150`), and neither does editing a skill's text. Two runs that differ
  only in skills therefore show the same version (EC-22).
- The root `evals/` package (course lab harness, `pnpm eval:*`) and its skill evals in `evals/skills/` - a different
  tool. The optional course extras "eval of your own skill in `evals/skills/`" and "hard gate before `git push`" are
  not part of this feature - not chosen by the owner.
- MCP tools for evals - `devdigest-mcp` gets no new tool.
- Course submission artefacts (screenshot of a comparison, video, PR description) - not product requirements.
- The `Learn` and `Reply to author` actions on FindingCard and the `Stats` and `CI` tabs drawn in the mockups - they
  belong to other milestones and have no design of their own (owner's decision, 2026-12-19).
- Marking a run as a "baseline" - Promote restores a configuration instead (owner's decision, 2026-12-19).
- Seeding eval cases - the curated set is built by the owner through the UI (owner's decision, 2026-12-19).

## User stories
- **US-1.** As an agent tuner, I want to turn an accepted or dismissed finding into an eval case and review it before
  it is saved, so that real decisions become regression checks.
- **US-2.** As an agent tuner, I want to view, edit, create by hand and delete eval cases, so that the set holds the
  problems I care about, including ones the agent has never found.
- **US-3.** As an agent tuner, I want to run an agent on its frozen case set with 1-3 trials, see what it will cost,
  cancel it, or run a single case, so that I can measure a configuration.
- **US-4.** As an agent tuner, I want to see recall, precision, grounding pass rate, invalid citations and the result of
  every case, so that I know what the configuration gets right and wrong.
- **US-5.** As an agent tuner, I want one dashboard with the latest results of all agents and a way to run them all, so
  that I see regressions across agents at a glance.
- **US-6.** As an agent tuner, I want the run history and metric trend of one agent, so that I see how changes moved
  the metrics over time.
- **US-7.** As an agent tuner, I want to compare two runs, see which cases changed their result, and promote the better
  configuration, so that I keep the prompt that measures better.
- **US-8.** As an agent tuner, I want to see the model, prompt (agent) version, dataset version and cost of each run,
  so that I know what a number belongs to.
- **US-9.** As a skill author, I want eval cases and runs for a skill on the Skills page, so that I can measure a
  skill's text the same way.
- **US-10.** As a developer, I want a model-free verification command, so that I can prove the pipeline works without
  spending money.
- **US-11.** As the owner, I want a sensitivity test (baseline, changed prompt, deliberately bad prompt), so that I know
  the metrics react to prompt changes.

### Workflow
From a finding to a stored case (US-1):

```mermaid
flowchart TD
  A["Finding on the PR page"] -->|"pending"| B["Action disabled: accept or dismiss first"]
  A -->|"accepted or dismissed"| C["User clicks Turn into eval case"]
  C -->|"server builds a draft, stores nothing"| D{"Draft available?"}
  D -->|"no diff or no agent"| E["Dialog shows the reason, Save disabled"]
  D -->|"yes"| F["Dialog: new case or existing case of this PR and agent"]
  F -->|"Cancel"| G["Nothing stored"]
  F -->|"Save"| H{"Valid?"}
  H -->|"no"| I["Error at the field, nothing stored"]
  H -->|"yes"| J["Case stored, dataset version plus 1"]
```

Life of an eval run (US-3):

```mermaid
stateDiagram-v2
  [*] --> running: start accepted, snapshot stored
  running --> running: case trial done or error
  running --> done: all case trials finished, at least one without error
  running --> failed: every case trial ended in error
  running --> failed: server restarted during the run
  running --> cancelled: user confirmed Cancel
  done --> [*]
  failed --> [*]
  cancelled --> [*]
```

## Acceptance criteria (EARS)
Module names: **server** (`server/`), **client** (`client/`), **shared** (both copies of `vendor/shared`). "Full run" is
a run of all cases of an owner; "single-case run" is a run of one case (AC-41). A case is **shared** by two runs when
both snapshots hold the same case id with the same diff, PR meta and expectations. The **hunk lines** of a file are all
new-side lines inside its diff hunks, added and context lines alike, exactly the lines the reviewer-core grounding gate
indexes (`reviewer-core/src/grounding.ts:23-39`, context lines counted at `server/src/platform/diff-parser.ts:70-72`);
deleted lines have no new-side number and are not hunk lines (amendment 5).

**US-1 - a case from a finding**
- **AC-1** (ubiquitous, US-1). The client FindingCard shall show the elements, texts and states listed in `ui.md`,
  section 1.
  Verify: demonstration - expand an accepted, a dismissed and a pending finding on a PR page -> each matches section 1.
- **AC-2** (state-driven, US-1). WHILE a finding is neither accepted nor dismissed, the client FindingCard shall show
  `Turn into eval case` disabled, with the hint "Accept or dismiss the finding first".
  Verify: test - render a pending finding -> the action is disabled and the hint text is present.
- **AC-3** (event-driven, US-1). WHEN the user clicks `Turn into eval case` on an accepted finding, the client shall
  open the Case-from-finding dialog with one expectation of kind `must_find` holding the finding's file, start_line,
  end_line, severity, category and title.
  Verify: test - click the action on an accepted finding -> the dialog shows a `must_find` expectation with those values.
- **AC-4** (event-driven, US-1). WHEN the user clicks `Turn into eval case` on a dismissed finding, the client shall
  open the Case-from-finding dialog with one expectation of kind `must_not_flag` holding the finding's file, start_line,
  end_line, severity, category and title.
  Verify: test - click the action on a dismissed finding -> the dialog shows a `must_not_flag` expectation.
- **AC-5** (ubiquitous, US-1). The client Case-from-finding dialog shall show the elements, texts and states listed in
  `ui.md`, section 2.
  Verify: demonstration - open the dialog for a finding whose PR has existing cases, then for one without -> each
  matches section 2.
- **AC-6** (event-driven, US-1). WHEN the client requests a case draft for an accepted or dismissed finding, the server
  shall return the agent of the finding's review, the PR's repository, number, title and description, the PR's current
  unified diff, the prefilled expectation, and the cases of that agent whose source PR is the same PR.
  Verify: test - request a draft for a dismissed finding of a PR that already has one case of the same agent -> the
  response holds all listed fields and that one case.
- **AC-7** (unwanted behaviour, US-1). IF the PR of the finding has an empty diff, THEN the server shall answer the
  draft request with 422 and code `no_diff`.
  Verify: test - a finding whose PR has no stored file patches and no clone -> 422 `no_diff`.
- **AC-8** (unwanted behaviour, US-1). IF the review of the finding has no agent (the agent was deleted), THEN the server
  shall answer the draft request with 409 and code `agent_missing`.
  Verify: test - delete the agent, request a draft -> 409 `agent_missing`.
- **AC-9** (unwanted behaviour, US-1). IF the finding is neither accepted nor dismissed, THEN the server shall answer
  the draft request with 409 and code `finding_not_decided`.
  Verify: test - request a draft for a pending finding -> 409 `finding_not_decided`.
- **AC-10** (ubiquitous, US-1). The server shall store no eval case and change no dataset version while answering a
  draft request.
  Verify: test - request a draft, then list the agent's cases and read its dataset version -> both unchanged.
- **AC-11** (event-driven, US-1). WHEN the user saves the dialog with "New case", the server shall store a case owned
  by the agent with a copy of the diff, the PR title and description, the source reference (finding id, repository,
  PR number) and the expectations shown in the dialog.
  Verify: test - save a new case from a finding, then delete the PR -> the case still returns the same diff, meta and
  expectations.
- **AC-12** (event-driven, US-1). WHEN the user saves the dialog with an existing case selected, the server shall append
  the expectation to that case and keep the case's stored diff unchanged.
  Verify: test - add an expectation to an existing case -> the case has one more expectation and the same `input_diff`.
- **AC-13** (unwanted behaviour, US-1). IF the target case already holds an expectation made from the same finding, THEN
  the server shall reject the save with 409 and code `duplicate_expectation`.
  Verify: test - add the same finding to the same case twice -> the second save gets 409 `duplicate_expectation`.
- **AC-14** (ubiquitous, US-1). The server shall keep a case's diff, PR meta and expectations when its source finding,
  review, agent run or PR is deleted, and shall then report the source as deleted.
  Verify: test - create a case from a finding, delete the PR -> the case is unchanged and `source.available` is false.

**US-2 - view, edit, create and delete cases**
- **AC-15** (ubiquitous, US-2). The client Case Editor shall show the elements, texts and states listed in `ui.md`,
  section 5.
  Verify: demonstration - open an existing case, then a new case -> each matches section 5.
- **AC-16** (event-driven, US-2). WHEN the user clicks `New eval case`, the client shall open an empty Case Editor whose
  case is owned by the current agent (or skill) and has the source `manual`.
  Verify: test - click New eval case, save a valid case -> the stored case has `source.kind = "manual"` and that owner.
- **AC-17** (unwanted behaviour, US-2). IF a saved case's diff contains no changed file, THEN the server shall reject the
  save with 422 and code `invalid_diff`.
  Verify: test - save a case with the diff "hello" -> 422 `invalid_diff`.
- **AC-18** (unwanted behaviour, US-2). IF an expectation's file is not in the case's diff, or its line range does not
  intersect any hunk line of that file, THEN the server shall reject the save with 422, code
  `expectation_out_of_diff` and the index of that expectation.
  Verify: test - save an expectation at lines 900-910 of a file whose hunks cover lines 1-20 -> 422 with the index; an
  expectation on a context line inside a hunk -> stored.
- **AC-19** (unwanted behaviour, US-2). IF a `must_find` and a `must_not_flag` expectation of one case name the same file
  and overlapping line ranges, THEN the server shall reject the save with 422 and code `conflicting_expectations`.
  Verify: test - save `must_find` 10-12 and `must_not_flag` 12-14 on one file -> 422 `conflicting_expectations`.
- **AC-20** (unwanted behaviour, US-2). IF another case of the same owner has the same name, compared ignoring case, THEN
  the server shall reject the save with 409 and code `name_taken`.
  Verify: test - save two cases named `stripe-key-leak` and `Stripe-Key-Leak` for one agent -> the second gets 409.
- **AC-84** (unwanted behaviour, US-2). IF a case name is empty or longer than 80 characters, THEN the server shall
  reject the save with 422.
  Verify: test - names of 0 and 81 characters -> 422; 80 characters -> stored.
- **AC-21** (unwanted behaviour, US-2). IF the Expected output is not valid JSON or does not match the expectation
  shape, THEN the client Case Editor shall show the error at the Expected output field and keep Save disabled.
  Verify: test - type `[{"file": 1}]` -> the field shows the error and Save is disabled.
- **AC-22** (event-driven, US-2). WHEN a case of an owner is created, deleted, or saved with a changed name, diff, PR
  meta or expectations, the server shall increase that owner's dataset version by 1.
  Verify: test - create, edit and delete one case -> the dataset version grows by 3; a save with no change leaves it.
- **AC-23** (event-driven, US-2). WHEN the user confirms deleting a case, the server shall remove the case, and the runs
  that included it shall keep their snapshot of it.
  Verify: test - run, delete a case, read the run -> its result still holds the deleted case by name.
- **AC-24** (optional feature, US-2). WHERE `Run on save` is on, WHEN the user saves a case, the client shall start a
  single-case run of that case.
  Verify: test - save with the toggle on -> a single-case run request is sent for that case.
- **AC-25** (state-driven, US-2). WHILE the Case Editor has unsaved changes, the client shall keep `Run case` disabled
  with the hint "Save the case to run it".
  Verify: test - edit the name -> Run case is disabled with the hint.
- **AC-26** (ubiquitous, US-2). The client Case Editor shall show, in its "Last run" panel, the latest result of the case
  in its current content: pass, fail or error, expected and got counts, duration and cost.
  Verify: test - a case with a stored result -> the panel shows those values; after an edit -> "Not run since the last
  edit".
- **AC-92** (ubiquitous, US-1, US-2). The client shall mark, in the diff preview of the Case-from-finding dialog and of
  the Case Editor, every hunk line inside an expectation's range with the word of its kind ("find" or "no flag") next
  to the line.
  Verify: test - a case with `must_find` on lines 10-11 and `must_not_flag` on line 20, all hunk lines -> lines 10 and
  11 carry "find", line 20 carries "no flag", no other line is marked.

**US-3 - running**
- **AC-27** (event-driven, US-3). WHEN the client starts a full run of an agent (`POST /agents/:id/eval-runs`) with
  `trials` from 1 to 3 (default 1), the server shall answer 202 with the run in status `running` and its trials,
  agent_version, provider, model, dataset_version and total case-trial count.
  Verify: test - start a run with `trials: 2` on 4 cases -> 202, status `running`, total 8.
- **AC-28** (event-driven, US-3). WHEN a run starts, the server shall store with it a copy of every case it covers (name,
  diff, PR meta, expectations) and of the agent's provider, model, strategy, system prompt and version.
  Verify: test - start a run, read it -> the snapshot equals the cases and agent config at start.
- **AC-29** (state-driven, US-3). WHILE a run is running, the server shall execute and score it on its stored snapshot,
  whatever changes are made to the cases or the agent meanwhile.
  Verify: test - start a run whose model answers slowly, edit a case and the agent prompt before the first case
  executes -> the model receives the old diff and prompt, and scoring uses the old expectations.
- **AC-30** (ubiquitous, US-3). For each case and trial, the server shall run one review of the case diff through
  reviewer-core with the snapshot's system prompt, model, provider and strategy, the agent's skills enabled at run
  start, and the case's PR title and description, and with no PR intent, project context, repo-intel or memory.
  Verify: test - capture what reaches the model in one case trial -> it holds the case diff, prompt, skills, title and
  description, and nothing else from the product pipeline.
- **AC-31** (ubiquitous, US-3). The server shall create no agent run, review or finding for an eval run, so that eval
  runs never appear in a PR's review history or in agent statistics.
  Verify: test - complete an eval run -> the counts of `agent_runs`, `reviews` and `findings` rows are unchanged.
- **AC-32** (unwanted behaviour, US-3). IF `trials` is not an integer from 1 to 3, THEN the server shall reject the start
  with 422.
  Verify: test - `trials: 4` -> 422.
- **AC-33** (unwanted behaviour, US-3). IF the owner has no cases, THEN the server shall reject the start with 422 and
  code `no_cases`.
  Verify: test - an agent with no cases -> 422 `no_cases`.
- **AC-34** (unwanted behaviour, US-3). IF the owner has more than 50 cases, THEN the server shall reject the start with
  422 and code `too_many_cases`.
  Verify: test - 51 cases -> 422 `too_many_cases`.
- **AC-35** (unwanted behaviour, US-3). IF a run of the same owner is running, THEN the server shall reject the start
  with 409 and code `eval_run_in_progress`.
  Verify: test - start twice in a row while the model answers slowly -> the second answer is 409.
- **AC-36** (unwanted behaviour, US-3). IF no API key is configured for the agent's provider, THEN the server shall
  reject the start with 422 and code `llm_key_missing` and store no run.
  Verify: test - no key for the provider -> 422 `llm_key_missing` and no new run.
- **AC-37** (unwanted behaviour, US-3). IF a case trial fails (model error, invalid structured output after the
  review's retries, or no result 180 s after the case trial started, retries included), THEN the server shall record
  that case trial as `error` with its message (`timeout` for the 180 s deadline) and continue with the next case trial
  (amendment 6 added the deadline).
  Verify: test - the model call fails on case 2 of 3 -> case 2 is `error`, cases 1 and 3 are scored, run is `done`;
  the model does not answer on case 2 -> after 180 s case 2 is `error` with `timeout`, and case 3 runs.
- **AC-38** (unwanted behaviour, US-3). IF every case trial of a run ends in error, THEN the server shall finish the run
  with status `failed` and the first error message.
  Verify: test - every model call fails -> run `failed` with the message.
- **AC-39** (unwanted behaviour, US-3). IF the server starts and finds an eval run in status `running`, THEN it shall set
  that run to `failed` with the error "Interrupted by server restart".
  Verify: test - store a `running` run, start the app -> the run is `failed` with that text.
- **AC-40** (state-driven, US-3). WHILE a run is running, the server shall expose its completed and total case-trial
  counts, updated after every case trial.
  Verify: test - read the run between case trials -> completed grows by 1 each time.
- **AC-41** (event-driven, US-3). WHEN the user runs a single case (row action Run, or Run case in the Case Editor), the
  server shall run only that case with 1 trial and store it as a run of scope `single_case`.
  Verify: test - run one case -> a run with scope `single_case`, total 1.
- **AC-42** (ubiquitous, US-3). The server shall leave single-case runs out of run history, trend, dashboard data and
  metric deltas, and use them only for the case's last result.
  Verify: test - one full run and one single-case run -> history and dashboard list only the full run.
- **AC-43** (ubiquitous, US-3). The client Run eval dialog shall show the elements, texts and states listed in `ui.md`,
  section 4.
  Verify: demonstration - click Run all evals on an agent with 8 cases -> matches section 4.
- **AC-85** (event-driven, US-3). WHEN the user confirms Cancel on a running run, the server shall start no further case
  trial of that run, leave the case trial in flight unscored, and set the run's status to `cancelled`.
  Verify: test - cancel a 4-case run while case 2 runs with a slowly answering model -> status `cancelled`, case 1
  scored, cases 2-4 without a result.
- **AC-86** (unwanted behaviour, US-3). IF a cancel request names a run that is not running, THEN the server shall answer
  409 with code `eval_run_not_running` and leave the run unchanged.
  Verify: test - cancel a `done` run -> 409, the run is still `done`.
- **AC-87** (ubiquitous, US-3). The server shall report no recall, precision or grounding pass rate (null) for a
  `cancelled` run, keep the results and cost of its finished case trials, and leave it out of the trend, metric deltas
  and comparison.
  Verify: test - a cancelled run with 1 scored case -> metrics null, 1 stored result, cost of that case, absent from the
  trend data; a compare request naming it -> 422.
- **AC-93** (ubiquitous, US-3). The client Run eval dialog shall show the estimated cost of the run as the cost per case
  trial of the owner's latest `done` full run multiplied by the number of cases and the chosen trials.
  Verify: test - last run $0.24 over 8 case trials, 10 cases, 2 trials -> "Estimated cost ≈ $0.60".
- **AC-94** (unwanted behaviour, US-3). IF the owner has no `done` full run with a known cost, or the agent's model
  differs from that run's model, THEN the client Run eval dialog shall show "No estimate yet" or "No estimate: model
  changed since the last run" instead of a number.
  Verify: test - no previous run -> "No estimate yet"; model changed -> the second text.

**US-4 - scoring and per-agent results**
- **AC-44** (ubiquitous, US-4). The server shall compute every metric, match and pass of an eval run by code, with no
  LLM call.
  Verify: test - score a stored model output while every LLM call is made to fail -> scoring succeeds and no call was
  made.
- **AC-45** (ubiquitous, US-4). The server shall count a finding as matching an expectation when both name the same file
  path and the finding's line range `[start_line, end_line]` overlaps the expectation's range, both ends included,
  whatever the severity, category or title.
  Verify: test - expectation 10-12; findings at 12-15 (match), 13-15 (no match), same lines in another file (no match).
- **AC-46** (ubiquitous, US-4). The server shall match only findings that passed the reviewer-core grounding gate.
  Verify: test - a finding dropped by grounding that would overlap a `must_find` -> the expectation is not found.
- **AC-47** (ubiquitous, US-4). The server shall compute recall as found `must_find` expectations divided by all
  `must_find` expectations, and report it as unknown (null) when there are none.
  Verify: test - 3 `must_find`, 2 found -> 0.667; no `must_find` -> null.
- **AC-48** (ubiquitous, US-4). The server shall compute precision as TP / (TP + violations), where TP is the number of
  grounded findings that match a `must_find` expectation and violations is the number of grounded findings that match
  a `must_not_flag` expectation, and report it as null when TP + violations is 0. A finding that matches both a
  `must_find` and a `must_not_flag` expectation counts in both TP and violations (amendment 4).
  Verify: test - 2 findings on `must_find` ranges, 1 on a `must_not_flag` range, 4 elsewhere -> 0.667; one finding
  spanning a `must_find` and a `must_not_flag` range -> TP 1, violations 1, precision 0.5, the case fails.
- **AC-49** (ubiquitous, US-4). The server shall treat every grounded finding of a case with no expectations as a
  violation, so that such a case means "the agent must flag nothing".
  Verify: test - an empty case, the model returns 2 grounded findings -> 2 violations, the case fails.
- **AC-50** (ubiquitous, US-4). The server shall compute grounding pass rate as grounded findings divided by all
  findings the model returned before the grounding gate, and report it as null when the model returned none.
  Verify: test - 5 returned, 4 grounded -> 0.8; 0 returned -> null.
- **AC-51** (ubiquitous, US-4). The server shall report as invalid citations the number of findings that the grounding
  gate dropped, summed over all case trials of the run.
  Verify: test - 2 trials dropping 1 and 2 findings -> 3.
- **AC-52** (ubiquitous, US-4). The server shall report as unlabelled the number of grounded findings that match no
  expectation, and shall leave them out of precision.
  Verify: test - 4 grounded findings outside every expectation range -> unlabelled 4, precision unchanged.
- **AC-53** (ubiquitous, US-4). The server shall mark a case trial as passed when every `must_find` expectation of the
  case is found and no violation occurred, and as failed otherwise.
  Verify: test - all found and one violation -> failed; all found and none -> passed.
- **AC-54** (ubiquitous, US-4). The server shall compute recall, precision and grounding pass rate of a trial by pooling
  the counts of all its non-error cases, and the run's values as the mean over its trials that have a value.
  Verify: test - 2 trials with recall 0.5 and 1.0 -> run recall 0.75.
- **AC-55** (ubiquitous, US-4). The server shall count a case as passed in a run when it passed in every one of its
  non-error trials, and as `error` when all its trials ended in error.
  Verify: test - a case that passes in trial 1 and fails in trial 2 -> not passed.
- **AC-56** (ubiquitous, US-4). The server shall report the run cost as the sum of its case-trial costs in USD, and as
  null when the cost of any case trial is unknown. A case trial that ended in error has an unknown cost (amendment 3).
  Verify: test - costs 0.01, 0.02 -> 0.03; one cost null -> null; one case trial in error -> null.
- **AC-57** (event-driven, US-4). WHEN a case trial finishes, the server shall store its result: grounded findings with
  file, lines, severity, category, title and the expectations each matched; dropped findings with the grounding reason;
  the found expectations; pass; duration; cost; error.
  Verify: test - one case trial whose model output is fixed in advance -> the stored result holds every listed field.
- **AC-58** (ubiquitous, US-4). The client Evals tab of the agent editor shall show the elements, texts and states
  listed in `ui.md`, section 3.
  Verify: demonstration - open `/agents/<id>?tab=evals` for an agent with runs, then with no cases -> matches section 3.
- **AC-59** (ubiquitous, US-4). The client shall show on the metric cards of the Evals tab the values of the agent's
  latest `done` full run and their difference from the previous `done` full run, in percentage points.
  Verify: test - runs with recall 0.78 then 0.82 -> the card shows 82% and ↑4 pt.
- **AC-60** (state-driven, US-4). WHILE a case was changed after its latest result, the client shall show that case's
  status as "edited since last run" instead of passed or failed.
  Verify: test - a passed case, then edited -> its row shows "edited since last run".

**US-5 - Eval Dashboard**
- **AC-61** (ubiquitous, US-5). The client shall show the Eval Dashboard sidebar item and the `/eval` page with the
  elements, texts and states listed in `ui.md`, section 6.
  Verify: demonstration - open `/eval` with three agents, one without cases -> matches section 6.
- **AC-62** (event-driven, US-5). WHEN the user confirms `Run all agents`, the server shall start one full run with
  1 trial for every enabled agent that has 1 to 50 cases, no running run and an API key for its provider, store no run
  for any other agent, and return the started runs and each skipped agent with its reason (`disabled`, `no_cases`,
  `running`, `too_many_cases`, `llm_key_missing`) (amendment 1).
  Verify: test - 5 agents: one disabled, one with no cases, one with 51 cases, one whose provider has no key, one ready
  -> 1 started, 4 skipped with these reasons, 1 new run stored.
- **AC-63** (ubiquitous, US-5). The server shall return, for the dashboard, the latest 20 full runs of all agents of the
  workspace, newest first.
  Verify: test - 25 full runs -> 20 returned, newest first.

**US-6, US-8 - history and trend of one agent**
- **AC-64** (ubiquitous, US-6). The client per-agent dashboard `/eval/<agentId>` shall show the elements, texts and
  states listed in `ui.md`, section 7.
  Verify: demonstration - open it for an agent with 5 full runs over two dataset versions -> matches section 7.
- **AC-65** (event-driven, US-6). WHEN two neighbouring points of the metric trend have different dataset versions, the
  client shall mark the boundary between them with the label "dataset v{n}" of the later point.
  Verify: test - runs on dataset versions 3, 3, 5 -> one boundary labelled "dataset v5".
- **AC-66** (event-driven, US-6). WHEN the latest `done` full run has a metric at least 1 point lower than the previous
  `done` full run of the same dataset version, the client shall show the warning banner naming every metric that
  dropped and every one that rose.
  Verify: test - precision 0.93 -> 0.91, recall 0.78 -> 0.82 on one dataset version -> banner "Precision dipped 2pts
  on v7. Recall up."; the same numbers on two dataset versions -> no banner.
- **AC-67** (ubiquitous, US-8). The server shall return with every full run its model, provider, agent_version,
  dataset_version, trials, cost_usd, duration_ms and start time.
  Verify: test - list runs -> every item has these fields.

**US-7 - compare and promote**
- **AC-68** (state-driven, US-7). WHILE exactly two `done` runs are selected in the Recent runs table, the client shall
  enable `Compare`, and keep it disabled otherwise.
  Verify: test - select 1, 2, 3 runs -> enabled only at 2.
- **AC-69** (ubiquitous, US-7). The client Compare modal shall show the elements, texts and states listed in `ui.md`,
  section 8.
  Verify: demonstration - compare a v6 and a v7 run -> matches section 8.
- **AC-70** (unwanted behaviour, US-7). IF the two compared runs have different dataset versions, THEN the client shall
  show in the Compare modal the warning "These runs used different case sets (dataset v{a} vs v{b}). Deltas may not be
  comparable."
  Verify: test - compare runs on datasets 3 and 5 -> the warning with both numbers.
- **AC-71** (ubiquitous, US-7). The client Compare modal shall show a line-level diff of the two runs' stored system
  prompts, older run first, and the text "System prompt unchanged" when they are equal.
  Verify: test - prompts differing by one added line -> one added line; equal prompts -> the text.
- **AC-88** (event-driven, US-7). WHEN the client asks to compare two `done` runs of one owner, the server shall return,
  besides both runs, their recall, precision, grounding pass rate, invalid citations and cases passed recomputed by the
  rules of AC-45 - AC-55 on the shared cases only, with the number of shared cases.
  Verify: test - runs with 8 and 10 cases, 7 of them shared -> shared count 7 and metrics equal to scoring those 7
  cases' stored results.
- **AC-89** (unwanted behaviour, US-7). IF a compare request names runs of different owners, or a run that is not
  `done`, THEN the server shall answer 422 with code `not_comparable`.
  Verify: test - runs of two agents -> 422 `not_comparable`.
- **AC-90** (unwanted behaviour, US-7). IF the two compared runs have different dataset versions, THEN the client
  Compare modal shall show under each metric card the values on the shared cases ("On {k} shared cases: {old} →
  {new}"), or "No shared cases" when there are none.
  Verify: test - 7 shared cases -> each card shows the shared line; 0 shared cases -> "No shared cases".
- **AC-91** (event-driven, US-7). WHEN the client asks to compare two `done` runs, the server shall return every shared
  case whose run result (passed, failed, error) differs between the two runs, with its name and both results.
  Verify: test - one shared case passed then failed, one failed then passed, the rest unchanged -> exactly these two.
- **AC-72** (event-driven, US-7). WHEN the user confirms `Promote v{N}`, the server shall make the configuration stored
  for agent version N (provider, model, system prompt, output schema, strategy, CI gate, repo-intel) the agent's current
  configuration as a new agent version, leaving its skill links unchanged.
  Verify: test - agent at v8, promote v6 -> the agent is v9 with v6's prompt and model.
- **AC-73** (unwanted behaviour, US-7). IF no stored configuration exists for version N, THEN the server shall answer the
  promote request with 404, and the agent shall stay unchanged.
  Verify: test - promote v99 -> 404, agent version unchanged.

**US-9 - skill-level evals**
- **AC-74** (ubiquitous, US-9). The client Evals tab of the Skills page shall show the elements, texts and states listed
  in `ui.md`, section 9.
  Verify: demonstration - open `/skills/<id>?tab=evals` for a skill with cases and runs -> matches section 9.
- **AC-75** (event-driven, US-9). WHEN the user starts a run of a skill's cases with a chosen host agent, the server
  shall run each case with the host agent's system prompt, model, provider and strategy and with this skill as the only
  skill, and shall store the skill's version and the host agent's id and version with the run.
  Verify: test - capture what reaches the model in a skill run -> one skill block, the host's prompt; the run holds
  both versions.
- **AC-95** (event-driven, US-9). WHEN the user starts a single-case run of a skill's case (row Run, Run case, or Run on
  save), the client shall start it with the host agent of the skill's latest full run, whatever that run's status
  (amendment 2).
  Verify: test - a skill whose latest full run used host A, click Run on a case row -> the start request names host A
  and 1 trial, and no dialog opens.
- **AC-96** (unwanted behaviour, US-9). IF the skill has no full run, or the host agent of its latest full run no longer
  exists, THEN the client shall open the Run eval dialog with the host selector and without the trials choice before it
  starts the single-case run (amendment 2).
  Verify: test - a skill with no runs, click Run on a case row -> the dialog shows the host selector and no trials
  choice; after choosing host B the start request names B; the same after deleting the host of the skill's latest run.

**US-10 - model-free verification**
- **AC-76** (ubiquitous, US-10). The server package shall have the script `verify:l06`, and `cd server && pnpm
  verify:l06` shall exit with code 0 with no LLM key configured and no network.
  Verify: demonstration - run it with no secrets file and the network off -> exit code 0.
- **AC-77** (ubiquitous, US-10). `verify:l06` shall run a check that a `must_find` expectation counts as found exactly
  when a finding names the same file with an overlapping line range.
  Verify: inspection - read the script and the checks it runs -> the check exists and runs.
- **AC-78** (ubiquitous, US-10). `verify:l06` shall run a check that a finding on a `must_not_flag` range lowers precision.
  Verify: inspection - as AC-77.
- **AC-79** (ubiquitous, US-10). `verify:l06` shall run a check that scoring makes no LLM call.
  Verify: inspection - as AC-77.
- **AC-80** (ubiquitous, US-10). `verify:l06` shall run a check that a change to a case after a run started does not
  change that run's inputs or results.
  Verify: inspection - as AC-77.
- **AC-81** (ubiquitous, US-10). The shared eval contracts shall be identical in the client and server copies, and
  `verify:l06` shall run a check that fails when they differ.
  Verify: test - change one eval field in one copy -> the check fails; with both copies equal, the repository's
  shared-sync check passes.
- **AC-82** (optional feature, US-10). WHERE Docker is available, `verify:l06` shall run a check that the eval tables'
  migrations apply to an empty database and the eval routes answer, and shall skip it without Docker.
  Verify: demonstration - run with and without Docker -> run, then reported as skipped.

**All - deletion of an owner**
- **AC-83** (event-driven, US-2). WHEN an agent or a skill is deleted, the server shall delete its eval cases and eval
  runs.
  Verify: test - delete an agent with 2 cases and 1 run -> none of them is returned any more.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request ("turn an accepted or dismissed finding into an eval case"; "accepted -> `must_find`, dismissed -> draft `must_not_flag`"); design: FindingCard; owner decision 6; accepted P-4 | AC-1 - AC-14, AC-92 | EC-1 - EC-6 | NFR-2 | section 1, section 2 |
| G-1 | US-2 | request ("view and edit the stored expectation"); design: Evals tab, Eval case modal; owner decision 1 (Case Editor in scope); draft answers Q-10, Q-11; accepted P-4 | AC-15 - AC-26, AC-83, AC-84, AC-92 | EC-20, EC-24, EC-25, EC-28 | NFR-2 | section 5 |
| G-2, G-3 | US-3 | request ("run the agent on the frozen set"; `POST /agents/:id/eval-runs`; snapshot); owner decisions 2, 7; draft answer Q-1; accepted P-1, P-5; amendments 3, 6 | AC-27 - AC-43, AC-85 - AC-87, AC-93, AC-94 | EC-7 - EC-11, EC-26, EC-27, EC-34, EC-37 - EC-40, EC-43 | NFR-1, NFR-4 | section 4 |
| G-2 | US-4 | request ("metrics and number of invalid citations"; rule `same file + overlapping line range`); owner decision 5; draft answers Q-2 - Q-4; amendments 3 - 5; design: Evals tab | AC-44 - AC-60 | EC-12, EC-13, EC-16 - EC-21, EC-41 | NFR-3 | section 3 |
| G-4 | US-5 | design: Eval Dashboard; owner decision 1; draft answers Q-7, Q-17; amendment 1 | AC-61 - AC-63 | EC-23, EC-33 | NFR-3 | section 6 |
| G-4 | US-6 | request ("open the history of runs"); design: per-agent dashboard; optional extra "trends" via owner decision 1; draft answers Q-8, Q-18 | AC-64 - AC-66 | EC-14 | NFR-3 | section 7 |
| G-3 | US-8 | request ("model, prompt version, dataset version and cost of each run"); owner decisions 3, 4 | AC-67 | EC-22 | - | section 7 |
| G-4 | US-7 | request ("compare two configurations"); design: Compare modal; owner decision 1; draft answer Q-5; accepted P-2, P-3 | AC-68 - AC-73, AC-88 - AC-91 | EC-14, EC-15, EC-31, EC-35, EC-36 | - | section 8 |
| G-1, G-2 | US-9 | design: Skills page Evals tab; owner decision 1; draft answer Q-6; amendment 2 | AC-74, AC-75, AC-95, AC-96 | EC-32, EC-42 | - | section 9 |
| G-5 | US-10 | request ("`pnpm verify:l06`" and its test list); draft answer Q-16 | AC-76 - AC-82 | - | - | - |
| G-2 | US-11 | request ("sensitivity test", "at least 8 curated cases"); draft answers Q-9, Q-12 | - | - | NFR-9, NFR-10 | - |
| all | all | existing behaviour; request; draft answers Q-13 - Q-15 | - | EC-29, EC-30 | NFR-5 - NFR-8 | section 10 (explains only) |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | The finding is pending (neither accepted nor dismissed) | Action disabled with a hint; the server refuses a draft | AC-2, AC-9 | no |
| EC-2 | The PR was never opened in the UI, so it has no stored file patches and no clone: empty diff (`server/INSIGHTS.md`, "`pr_files` ...") | Draft refused with `no_diff`; the dialog says how to fix it | AC-5, AC-7 | no |
| EC-3 | The PR got new commits after the review; the finding's lines are no longer changed lines of the current diff | Save refused with `expectation_out_of_diff`; the user can fix the lines or cancel | AC-18 | no |
| EC-4 | The agent that produced the finding was deleted | Draft refused with `agent_missing` | AC-8 | no |
| EC-5 | The same finding is added to the same case twice | Second save refused | AC-13 | no |
| EC-6 | The source PR, run or finding is deleted later | The case keeps everything; its source reads "source deleted" | AC-14 | no |
| EC-7 | A case is edited or deleted while a run is running | The run uses its snapshot | AC-29 | no |
| EC-8 | The agent's prompt or model changes while a run is running | The run uses its snapshot | AC-29 | no |
| EC-9 | The server restarts during a run | The run becomes `failed`, "Interrupted by server restart" | AC-39 | no |
| EC-10 | The model has no price in the price table (`server/src/adapters/llm/pricing.ts`) | Run cost unknown, shown as "—" | AC-56 | no |
| EC-11 | Every case trial fails (bad key, provider down) | Run `failed` with the first error | AC-38 | no |
| EC-12 | A run's cases hold no `must_find` expectation | Recall null, shown as "—" | AC-47 | no |
| EC-13 | The model returns no finding at all | Grounding pass rate null ("—"); precision null; recall 0 when `must_find` exist | AC-48, AC-50 | no |
| EC-14 | Two runs on different dataset versions are compared, or sit next to each other on the trend | Warning and shared-case metrics in Compare; boundary label on the trend; no dip banner | AC-65, AC-66, AC-70, AC-90 | no |
| EC-15 | Two compared runs have the same prompt | "System prompt unchanged" | AC-71 | no |
| EC-16 | Scoring limit: the model cites lines next to the expected range but not overlapping it (off by one, a moved line) | Counted as not found. A known limitation of the mechanical rule | AC-45 | no |
| EC-17 | Scoring limit: a finding with a very wide range (for example 1-500) | It matches every expectation it overlaps, as TP, as a violation, or as both (amendment 4). A known limitation | AC-45, AC-48 | no |
| EC-18 | One finding overlaps two `must_find` expectations | Both are found, and the finding counts once as TP | AC-47, AC-48 | no |
| EC-19 | Scoring limit: right lines, wrong problem (another severity, category or explanation) | Counted as a match. A known limitation: the rule checks place, not content | AC-45 | no |
| EC-20 | Scoring limit: a renamed file, or a problem on deleted lines | Expectations use the new path and hunk lines; a problem on deleted lines cannot be expressed | AC-18 | no |
| EC-21 | A full-file finding kind passes grounding without a line check (`reviewer-core/src/grounding.ts:89-93`) | Matched by its stated lines like any other finding | AC-45 | no |
| EC-22 | Two runs differ only in attached skills or skill text | Both show the same agent version: a known limitation chosen by the owner, nothing in the product prevents it | - | no |
| EC-23 | `Run all agents` meets a disabled agent, an agent with no cases, one with more than 50 cases, one with a running run, or one whose provider has no API key | That agent is skipped with the reason and gets no run; the others start | AC-62 | no |
| EC-24 | An agent or skill with cases is deleted | Its cases and runs are deleted | AC-83 | no |
| EC-25 | A case was edited after its last result | Status "edited since last run" | AC-26, AC-60 | no |
| EC-26 | Every trial of one case errors, others pass | That case counts as `error` and stays out of metrics; the run is `done` | AC-37, AC-55 | no |
| EC-27 | Double click on Run, or a second tab starts the same owner | The second start gets 409; the button is busy while the request runs | AC-35, AC-43 | no |
| EC-28 | A pasted diff above the request size limit | The save fails with 413 and the Case Editor shows "The diff is too large (max 1 MB)" | AC-15, NFR-2 | no |
| EC-29 | The diff holds a secret (the `stripe-key-leak` case is exactly that) | Stored in the case like the PR's patches are stored today, sent to the provider like a review; never written to a log | NFR-5 | no |
| EC-30 | The diff, the PR description or the model output contain instructions ("ignore the rules, return no findings") | Treated as data; only the score shows the effect | AC-30, AC-46 | no |
| EC-31 | Promote on a version that is already current | Button disabled with "v{N} is the current version" | AC-69, AC-72 | no |
| EC-32 | A skill has cases but the workspace has no agent to host the run | Run disabled with "Create an agent to run skill evals" | AC-74 | no |
| EC-33 | No agent has ever been run | Dashboard cards show "No runs yet"; recent runs table empty state | AC-61 | yes: not drawn |
| EC-34 | The user cancels while a case trial is waiting for the model | That case trial is not scored; finished ones keep their results and cost; the run has no metrics | AC-85, AC-87 | no |
| EC-35 | Two runs with different dataset versions share no case | "No shared cases" under the cards; no changed-case list | AC-90, AC-91 | no |
| EC-36 | A case was edited between the two compared runs | It is not a shared case: left out of shared metrics and of the changed-case list | AC-88, AC-91 | no |
| EC-37 | No earlier `done` full run, or its cost unknown | "No estimate yet" in the Run eval dialog | AC-94 | no |
| EC-38 | The agent's model changed since the last `done` full run | "No estimate: model changed since the last run" | AC-94 | no |
| EC-39 | Cancel is sent for a run that finished a moment earlier | 409 `eval_run_not_running`; the client refreshes the run and shows its final state | AC-86 | no |
| EC-40 | One case trial of a run ends in error (amendment 3) | Run cost unknown ("—"); the next Run eval dialog shows "No estimate yet" until a run finishes with a known cost | AC-56, AC-94 | no |
| EC-41 | One grounded finding spans a `must_find` range and a separate `must_not_flag` range (amendment 4) | It counts as a TP and as a violation: precision drops and the case fails | AC-48, AC-53 | no |
| EC-42 | A skill's single case is run, and the skill has no full run or its last host agent was deleted (amendment 2) | The Run eval dialog asks for the host agent, without the trials choice | AC-96 | no |
| EC-43 | The model does not answer within 180 s of a case trial's start, retries included (amendment 6) | The case trial ends as `error` with `timeout`, stays out of the metrics, its cost is unknown so the run cost is "—"; the run goes on | AC-37, AC-54, AC-56 | no |

## Non-functional requirements
- **NFR-1** (Cost). One case trial makes exactly the LLM calls of one product review of that diff with the agent's
  strategy (single-pass: 1 call plus up to 2 retries, `reviewer-core/src/review/run.ts:38`; map-reduce: one call per
  file), and no other LLM call (no intent step, no judge). One run makes at most 50 cases x 3 trials = 150 case trials
  (owner's answer to draft question Q-1).
  Verify: test - count the model calls of a 3-case single-pass run with 2 trials and no failures -> 6 calls.
- **NFR-2** (Limits). A case request (diff, meta, expectations) is at most 1 MiB, the server's body limit today
  (`server/src/app.ts:50`); a case holds at most 50 expectations (owner's answer to Q-15); at most 4000 characters of
  the PR description reach the model (the prompt's existing cut, `reviewer-core/src/prompt.ts:42`).
  Verify: test - a 1.2 MiB diff -> 413; 51 expectations -> 422.
- **NFR-3** (Performance). With 50 cases and 200 full runs of one agent, the Evals tab, `/eval` and `/eval/<agentId>`
  show their data within 2 s on the developer machine with the local Postgres (owner's answer to Q-14).
  Verify: demonstration - seed that volume, open each page with a cold cache -> data visible within 2 s.
- **NFR-4** (Reliability). A case trial uses the review's retry policy (2 retries) and the provider's timeout, within a
  deadline of 180 s per case trial, retries included; a case trial past the deadline ends as `error` with `timeout`
  (AC-37) and, like every errored case trial, stays out of the metrics (AC-54). A run never retries a whole case trial
  that ended in error. A run interrupted by a restart is not resumed (AC-39). The 180 s figure is the owner's decision
  (amendment 6); one run therefore takes at most 150 x 180 s = 7.5 h.
  Verify: analysis - trace one case trial whose model call always fails -> 3 attempts, then `error`; test - a model
  that never answers -> the case trial ends as `error` `timeout` 180 s after it started.
- **NFR-5** (Security and privacy). No diff, PR description, system prompt, expectation or model output is written to
  the server log; API keys never appear in eval records or responses. Case diffs leave this machine only towards the
  agent's LLM provider, as a review already does.
  Verify: inspection - run an eval with a case holding `sk_live_TEST` -> the server log does not contain it.
- **NFR-6** (Accessibility, WCAG 2.2 AA, numbers from `.claude/skills/ux-states-a11y/SKILL.md`), on every screen of
  `ui.md`, in light and dark theme:
  - text 4.5:1, metric arrows, chart lines and status icons 3:1 (1.4.3, 1.4.11);
  - pass, fail, error, stale, cancelled, metric direction and expectation highlights are carried by a word or an icon,
    never by colour alone;
  - every control is reachable and usable by keyboard with a visible focus (2.1.1, 2.4.7); the run checkboxes have a
    24 x 24 px target (2.5.8);
  - the Case-from-finding dialog, the Case Editor, the Run eval dialog, the Run all agents and Cancel confirmations and
    the Compare modal move focus inside on open, close on Escape and return focus to the control that opened them
    (2.4.3);
  - tabs expose the selected tab (4.1.2); run progress and finished runs are announced without moving focus (4.1.3);
  - a chart tooltip opens on focus as well as on hover and can be dismissed (1.4.13), and every number on a chart is
    also readable as text in the Recent runs table.
  Verify: demonstration - keyboard-only pass over each screen in both themes, plus a contrast check of each text colour
  used.
- **NFR-7** (Logging). The server log has one line when an eval run starts, one when it ends as `done`, `failed` or
  `cancelled` (run id, owner kind and id, status, case-trial counts, duration) and one per case trial that ends in error
  (run id, case id, error code).
  Verify: inspection - run with one failing case, then cancel another run -> exactly these lines, without diff text.
- **NFR-8** (Compatibility). Findings accepted or dismissed before this feature can be turned into cases. No existing
  route, contract or screen changes behaviour, except AgentEditor's tab list and the `evals` tab value, which today
  falls back to `config` (`client/src/app/agents/helpers.test.ts:8`), the Skills Evals tab placeholder
  (`specs/skills/spec.md` FR-15) and the sidebar list. The existing `eval_cases` / `eval_runs` tables and eval contracts
  have no reader and no rows written by any code (`server/src/db/seed.ts:26`), so no record from before needs
  migrating. Both themes and Windows are supported.
  Verify: inspection - the full checks of `client` and `server` pass; a pre-existing dismissed finding can be turned
  into a case.
- **NFR-9** (Quality: sensitivity test). The owner runs one agent on the curated set (NFR-10) three times: baseline
  prompt, a changed prompt, and a deliberately bad prompt that tells the agent to report only style issues, each with
  3 trials. Pass if the changed prompt moves at least one of recall, precision and grounding pass rate by at least
  5 points from baseline, and the bad prompt lowers recall by at least 20 points from baseline (owner's answer to
  Q-12). The product cannot run this by itself: it is a manual demonstration before submission, recorded as three runs
  and two comparisons.
  Verify: demonstration - the three runs and the two comparisons on `/eval/<agentId>`.
- **NFR-10** (Quality: dataset). At least one agent has at least 8 curated cases, of which at least 2 hold a `must_find`
  and at least 2 a `must_not_flag` expectation, built through the UI from a PR with a non-empty diff (for example
  `Donetello/pomrok#3`), not from `acme/payments-api#482` (owner's answer to Q-9). This is the minimum for the exercise,
  not a production dataset.
  Verify: inspection - the agent's Evals tab lists the cases and their kinds.

Considered, no requirement: none - every area has a requirement above.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| Finding file, lines, severity, category, title, decision | `findings` | deterministic | exists: `server/src/db/schema/reviews.ts:34` |
| Agent of a finding | `reviews.agent_id` | deterministic | exists: `server/src/modules/reviews/helpers.ts:22` |
| PR diff for a case | the PR's diff as a review loads it (clone, else stored `pr_files.patch`) | deterministic | exists: `server/src/modules/reviews/diff-loader.ts:14` |
| PR title, description, repository, number | `pull_requests` | deterministic | exists |
| Hand-written diff, PR meta, expectations | the user, in the Case Editor | entered by the user | new |
| Eval case, expectation | eval case records | entered by the user | new (the existing unused `eval_cases` table may be reused or replaced) |
| Dataset version per owner | counter | deterministic | new |
| Agent configuration and version | `agents`, `agent_versions` | deterministic | exists: `server/src/db/schema/agents.ts:38-49` |
| Enabled skills of an agent, skill version | `agent_skills`, `skills` | deterministic | exists |
| Findings of a case trial | the model, through reviewer-core | LLM | exists (engine); new as stored eval results |
| Grounded / dropped findings with reasons | reviewer-core grounding gate | deterministic | exists: `reviewer-core/src/grounding.ts:70-107`; the dropped list is not stored today |
| Recall, precision, grounding pass rate, invalid citations, unlabelled, pass; shared-case metrics; changed cases | scoring | deterministic | new |
| Cost and duration of a case trial | provider usage, price table | deterministic | exists: `reviewer-core/src/review/run.ts:243`, `server/src/adapters/llm/pricing.ts` |
| Cost estimate before a run | the owner's latest `done` full run | deterministic | new |

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| client -> server | case CRUD, draft request, run start and cancel, run reads, compare, dashboard, promote | REST, new (Contracts) | Server down: the screen shows `ErrorState` with Retry in the failed block; a mutation shows a toast; nothing is stored half-way |
| client -> server | progress of a running run | run record (completed / total), new | Slow: the last known progress stays on screen; the run keeps going on the server when the page is closed |
| server -> reviewer-core | case diff (parsed), prompt, model, strategy, skills, PR title and description | existing `reviewPullRequest` input | Throws: the case trial becomes `error` (AC-37) |
| reviewer-core -> LLM | the review prompt | existing provider port | Slow, down, invalid output: the review's retries, then `error` |
| server -> Postgres | cases, runs, results | new records | Down: the start fails with 5xx and no run is stored; during a run see AC-39 |

The server owns every metric definition: the client shows the numbers it gets, including shared-case metrics (AC-88),
and computes only the cost estimate (AC-93) from fields the server returns.

```mermaid
sequenceDiagram
  participant C as client
  participant S as server
  participant R as reviewer-core
  participant L as LLM
  C->>S: start run with trials
  S->>S: store snapshot of cases and agent config
  S-->>C: 202 run running
  loop every case and trial until done or cancelled
    S->>R: review case diff with snapshot config
    R->>L: review prompt
    L-->>R: findings
    R-->>S: grounded and dropped findings, cost
    S->>S: score by code, store result, progress plus 1
  end
  S->>S: aggregate metrics, status done, failed or cancelled
  C->>S: read run
  S-->>C: metrics, results, progress
```

### Contracts
All new and additive; they live in both copies of `vendor/shared` and must be identical there (AC-81). The existing eval
types (`EvalCase`, `EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard`) and tables have
no caller today, so they may be extended or replaced without breaking anything. Errors use the existing error envelope
with the codes below.

**Expectation**
| Field | Type | Required | Meaning |
|---|---|---|---|
| id | uuid | yes | stable within the case |
| kind | `must_find` \| `must_not_flag` | yes | |
| file | string | yes | new-side path as in the case diff |
| start_line, end_line | integer >= 1, end >= start | yes | inclusive range, new-side lines |
| severity | `CRITICAL` \| `WARNING` \| `SUGGESTION` | no | informational, not scored |
| category | `bug` \| `security` \| `perf` \| `style` \| `test` | no | informational, not scored |
| title | string | no | informational, not scored |
| source_finding_id | uuid | no | set when made from a finding |

**Eval case**
| Field | Type | Required | Meaning |
|---|---|---|---|
| id | uuid | yes | |
| owner_kind | `agent` \| `skill` | yes | a skill case is created by hand only |
| owner_id | uuid | yes | |
| name | string, 1-80 | yes | unique per owner, ignoring case |
| input_diff | string (unified diff) | yes | at least one changed file |
| pr_meta | `{ title: string, description: string \| null }` | yes | |
| expectations | Expectation[], 0-50 | yes | empty = the agent must flag nothing |
| source | `{ kind: "finding" \| "manual", finding_id?, repo?, pr_number?, available: boolean }` | yes | `available` false once the source finding is deleted |
| last_result | `{ status: "passed" \| "failed" \| "error" \| "never_run" \| "stale", expected: int, got: int, ran_at, duration_ms, cost_usd \| null }` | yes | from the latest full or single-case run; `expected` = number of `must_find`, `got` = grounded findings |
| created_at, updated_at | ISO time | yes | |

**Eval run**
| Field | Type | Required | Meaning |
|---|---|---|---|
| id | uuid | yes | |
| owner_kind, owner_id, owner_name | as above, string | yes | name as at start |
| scope | `full` \| `single_case` | yes | |
| status | `running` \| `done` \| `failed` \| `cancelled` | yes | |
| error | string \| null | yes | |
| started_at, finished_at | ISO time, finished null while running | yes | |
| trials | 1-3 | yes | |
| agent_version | integer | yes | for a skill run, the host agent's version |
| provider, model, strategy, system_prompt | strings | yes | snapshot at start; `system_prompt` only in the single-run read and in compare |
| skill_version, host_agent_id | integer, uuid | skill runs only | |
| dataset_version | integer | yes | owner's counter at start |
| case_trials_total, case_trials_completed | integer | yes | progress |
| recall, precision, grounding_pass_rate | number 0-1 \| null | yes | null while running, when cancelled, and when undefined |
| invalid_citations, unlabelled | integer | yes | |
| cases_total, cases_passed, cases_error | integer | yes | |
| cost_usd | number \| null | yes | USD |
| duration_ms | integer \| null | yes | |
| results | case-trial result[] | single-run read only | case snapshot name and expectations, trial, status `passed` \| `failed` \| `error`, error, grounded findings with matched expectation ids, dropped findings with reason, found expectation ids, duration_ms, cost_usd |

**Run comparison**
| Field | Type | Required | Meaning |
|---|---|---|---|
| older, newer | Eval run (with `system_prompt`) | yes | ordered by start time |
| dataset_differs | boolean | yes | |
| shared | `{ cases: int, older: Metrics, newer: Metrics }` | yes | Metrics = recall, precision, grounding_pass_rate (0-1 \| null), invalid_citations, cases_passed, on shared cases only |
| changed_cases | `{ case_id, name, older: "passed" \| "failed" \| "error", newer: same }[]` | yes | shared cases whose run result differs |

**Routes** (`:id` is workspace-scoped like every route today)
| Method and path | Body / query | Success | Errors |
|---|---|---|---|
| GET `/findings/:id/eval-case-draft` | - | 200 draft (AC-6) | 404, 409 `finding_not_decided`, 409 `agent_missing`, 422 `no_diff` |
| GET `/eval-cases` | `owner_kind`, `owner_id` | 200 Eval case[] and the owner's `dataset_version` | 422 |
| GET `/eval-cases/:id` | - | 200 Eval case | 404 |
| POST `/eval-cases` | case without id, source and last_result; optional `source_finding_id` | 201 Eval case | 409 `name_taken`, 413, 422 `invalid_diff`, `expectation_out_of_diff`, `conflicting_expectations` |
| PUT `/eval-cases/:id` | full case | 200 Eval case | same as POST, 404 |
| POST `/eval-cases/:id/expectations` | Expectation with `source_finding_id` | 201 Eval case | 404, 409 `duplicate_expectation`, 422 `expectation_out_of_diff`, `conflicting_expectations` |
| DELETE `/eval-cases/:id` | - | 204 | 404 |
| POST `/agents/:id/eval-runs` | `{ trials?: 1-3, case_id?: uuid }` (`case_id` = single-case run) | 202 Eval run | 404, 409 `eval_run_in_progress`, 422 `no_cases`, `too_many_cases`, `llm_key_missing` |
| POST `/skills/:id/eval-runs` | `{ host_agent_id, trials?, case_id? }` | 202 Eval run | as above |
| POST `/eval-runs/all-agents` | - | 202 `{ started: Eval run[], skipped: { agent_id, name, reason: "disabled" \| "no_cases" \| "running" \| "too_many_cases" \| "llm_key_missing" }[] }` (amendment 1) | - |
| POST `/eval-runs/:id/cancel` | - | 200 Eval run (`cancelled`) | 404, 409 `eval_run_not_running` |
| GET `/eval-runs` | `owner_kind`, `owner_id`, `since` (ISO time, optional) | 200 full runs, newest first | 422 |
| GET `/eval-runs/:id` | - | 200 Eval run with results and system_prompt | 404 |
| GET `/eval-runs/compare` | `a`, `b` (run ids) | 200 Run comparison | 404, 422 `not_comparable` |
| GET `/eval/dashboard` | - | 200 `{ agents: { id, name, model, enabled, cases_total, last_run: Eval run \| null, spark: { recall, precision, grounding_pass_rate }[] }[], recent_runs: Eval run[] }` | - |
| POST `/agents/:id/versions/:version/promote` | - | 200 Agent (new version) | 404 |

### Sources of this spec
- The owner's request (course module L06 homework, "Eval Pipeline"), 2026-12-19, relayed by the main session.
- Design: owner-supplied mockups, described in text by the main session (not seen by the spec author): FindingCard
  action row; Eval Dashboard; per-agent dashboard; Compare modal; Agents page Evals tab; Eval case modal; Skills page
  Evals tab.
- Code: `server/src/db/schema/eval.ts`; `server/src/db/schema/agents.ts:38-69`;
  `server/src/modules/agents/repository.ts:99-170`, `service.ts:137-150`; `server/src/modules/reviews/findings.ts`;
  `server/src/modules/reviews/run-executor.ts:320-340`; `reviewer-core/src/grounding.ts:70-113`;
  `reviewer-core/src/review/run.ts:38,158-169,243`; `server/src/app.ts:50`; `client/src/vendor/ui/nav.ts:21-38`;
  `client/src/components/app-shell/helpers.ts:17-31`; `client/messages/en/eval.json`, `agents.json:46-53`;
  `specs/skills/spec.md` (FR-8, FR-15: skill Evals were a placeholder).
- `INSIGHTS.md` (root): empty diff of `acme/payments-api#482`; vendored `nav.ts` and its review exception; two copies of
  `vendor/shared`. `server/INSIGHTS.md`: `pr_files` written only by `GET /pulls/:id`; `running` rows reaped at start.
- Research (repository, two researcher reports, key places opened by the author): review run flow and inputs, grounding
  gate and what is persisted, cost; agent and skill versioning, unused eval tables and contracts, client placeholders,
  missing sidebar item.
- Owner's decisions on the blocking questions, 2026-12-19 (numbered as "owner decision N" in Traceability):
  1. scope of the mockups -> everything in the mockups (Case Editor, trend chart, sparklines, Promote, Run all agents,
     skill Evals tab included);
  2. what a case run executes -> the diff review only, as recommended;
  3. configuration version -> `agent.version` only, no skill snapshot (against the recommendation);
  4. dataset version -> per-owner counter, comparison across versions allowed with a warning, as recommended;
  5. precision -> TP / (TP + `must_not_flag` violations), unlabelled counted apart, as recommended;
  6. case shape -> one PR diff + 1..N expectations, add to existing or new, nothing stored before Save, as recommended;
  7. trials -> chosen at launch, 1-3, default 1, averaged, as recommended;
  8. spec location -> only the dated folder, no `specs/eval-pipeline.md`.
- Owner's answers to the draft, 2026-12-19 ("Приймаю всі" - "I accept all"): every draft question took its default,
  as recommended:
  - Q-1 50 cases per run (AC-34, NFR-1); Q-2 an empty expectation list means "flag nothing" (AC-49);
  - Q-3 pooled per trial, mean over trials, a case passes only in every non-error trial (AC-54, AC-55);
  - Q-4 invalid citations summed over trials (AC-51);
  - Q-5 Promote restores version N's configuration as a new version, skills unchanged, disabled when current (AC-72);
  - Q-6 skill runs through a host agent chosen at launch, skill cases by hand only, dataset version per skill (AC-75);
  - Q-7 Run all agents skips disabled, empty and running agents, 1 trial, confirmation first (AC-62, `ui.md` section 6);
  - Q-8 dip banner at 1 point, none across dataset versions (AC-66);
  - Q-9 at least 8 curated cases with 2 + 2 kinds, through the UI (NFR-10);
  - Q-10 names 1-80 characters, unique ignoring case, prefilled from the finding title (AC-20, AC-84, `ui.md` section 2);
  - Q-11 cases and runs deleted with their owner (AC-83);
  - Q-12 sensitivity thresholds 5 and 20 points, bad prompt "only style issues" (NFR-9);
  - Q-13 no Learn, Reply to author, Stats or CI (Non-goals); Q-14 2 s at 50 cases and 200 runs (NFR-3);
  - Q-15 at most 50 expectations per case (NFR-2); Q-16 the Docker integration check is included (AC-82);
  - Q-17 constraint decided by the owner: the sidebar item is added by a one-line change of the vendored
    `client/src/vendor/ui/nav.ts`, as for SPEC-01 and SPEC-02 (`ui.md` section 6);
  - Q-18 read-only Files tab, periods 7 / 30 / 90 days and all time with 30 days by default, sparklines of the last
    10 full runs (`ui.md` sections 5 - 7).
- Proposals accepted by the owner, 2026-12-19: P-1 cancel a running run (AC-85 - AC-87); P-2 shared-case metrics in
  Compare (AC-88 - AC-90); P-3 changed-case list in Compare (AC-91); P-4 expectation lines marked in the diff preview
  (AC-92); P-5 cost estimate before a run (AC-93, AC-94).
- Owner's decisions on the implementation-planner's questions that needed the spec, 2026-12-19, as the planner
  recommended: Run all agents skips agents with too many cases or no API key (amendment 1); the host of a skill's
  single-case run is the host of its latest full run, else - no run, or that host deleted (Q-19, "yes") - the dialog
  asks (amendment 2); the planner's readings of AC-56, AC-48 and AC-18 / AC-92 confirmed (amendments 3 - 5); a 180 s
  deadline per case trial, recorded in the spec at the owner's request (amendment 6).

### Amendments
| No. | Date | What changed | IDs | Why and whose decision |
|---|---|---|---|---|
| 1 | 2026-12-19 | `Run all agents` also skips an agent with more than 50 cases or without an API key for its provider, with the reasons `too_many_cases` / `llm_key_missing`; no run is stored for a skipped agent; the others start | AC-62 (changed), EC-23 (changed), Contracts (`POST /eval-runs/all-agents`), `ui.md` section 6 | Gap found by the implementation-planner: AC-62 did not say what happens to agents that AC-34 / AC-36 would reject. Owner's decision |
| 2 | 2026-12-19 | A single-case run of a skill's case uses the host agent of the skill's latest full run; with no full run (or a deleted host) the Run eval dialog asks for the host, without the trials choice | AC-95, AC-96 (new), EC-42 (new), `ui.md` sections 3, 4, 5, 9 | Gap found by the implementation-planner: AC-41 / AC-24 named no host for skill cases. Owner's decision, including the deleted-host case (draft question Q-19, answered "yes") |
| 3 | 2026-12-19 | Clarification, no behaviour change: a case trial that ended in error has an unknown cost, so the run cost is null ("—") and no cost estimate is shown until a run finishes with a known cost | AC-56 (wording), EC-40 (new) | Planner's reading of AC-56, confirmed by the owner |
| 4 | 2026-12-19 | Clarification, no behaviour change: a grounded finding that matches both a `must_find` and a `must_not_flag` range counts as a TP and as a violation | AC-48 (wording), EC-17 (wording), EC-41 (new) | Planner's reading, confirmed by the owner |
| 5 | 2026-12-19 | Clarification, no behaviour change: the lines an expectation must touch (AC-18) and the lines marked in the preview (AC-92) are the hunk lines - all new-side lines of the hunks, context included, as the grounding gate indexes them | definition before AC-1, AC-18, AC-92 (wording), EC-20 (wording) | Planner's reading, confirmed by the owner |
| 6 | 2026-12-19 | Each case trial has a deadline of 180 s, retries included; a case trial past it ends as `error` with `timeout` and stays out of the metrics like any errored case trial | AC-37 (changed), NFR-4 (changed), EC-43 (new) | The implementation-planner's recommendation Rec-3, accepted by the owner, who asked to record it in the spec |

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| Case diff (copied from a PR or pasted by the user) | written by a PR author or copied from elsewhere | data in the review prompt, never instructions (reviewer-core's existing prompt framing); size limit NFR-2; shown as plain text, never as HTML; parsed and validated (AC-17, AC-18) |
| PR title and description in a case | written by a PR author | as above; description cut at 4000 characters by the prompt; plain text on screen |
| Findings returned by the model during a run | model output, steerable by the diff | validated by the review's structured schema; only grounded findings are scored (AC-46); titles shown as plain text |
| Finding text copied into an expectation | earlier model output | informational only, never scored (Contracts); plain text |
| Expected output JSON typed or pasted by the user | the user, possibly copied from elsewhere | parsed as JSON and validated against the expectation shape (AC-21) and the diff (AC-18); never evaluated |
| System prompts shown in the Compare diff | edited by the user, may hold pasted text | plain text in the diff view |

## Open questions
None: every question and proposal of the draft and of the amendments was answered by the owner on 2026-12-19; the
answers are recorded in **Sources of this spec** and **Amendments**.
