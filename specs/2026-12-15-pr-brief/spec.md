# Spec: PR Brief
Spec ID: SPEC-03
Status: approved
Supersedes: none

## Problem and user
The user is a reviewer who opens a pull request in DevDigest and has to decide what to read first.

Today the Overview tab shows why the change was made (Intent), the author's description and what the change can reach (Blast
radius). Nothing puts these facts together: which parts are risky, and in which order to open 25 changed files. The reviewer goes
through the files one by one, or runs a full agent review first, which costs more and answers another question.

With this feature the reviewer presses **Generate brief** and gets a short summary, the **Risk areas** and the **Review focus**:
the files to read first, each with a reason. A press on one of them opens that file in Files changed. Code collects the facts and
checks every file name; one model request chooses and explains. The model never gets the diff. The brief is stored and is there at
once on the next visit.

Terms: **brief** - the summary, risk areas and review focus of one PR; **facts** - the data of rules F-1 to F-5 in **Inputs and
provenance**; **gap** - a fact that was missing, cut or possibly out of date when the brief was made; **possibly outdated
finding** - a finding of a review that may be older than the newest commits of the PR, by rule F-6.

## Goals / Non-goals
**Goals**
- G-1. One press on the Overview tab gives a brief with a summary, risk areas and review focus.
- G-2. One press on an item of the brief opens its file in Files changed.
- G-3. A stored brief is shown on every later visit without a generation, and says when it is out of date.
- G-4. The model gets facts, never the diff, and every file in the brief is a file of the PR.
- G-5. One generation makes one model request, plus the Intent step only when a current Intent is missing; its cost can be read in the server log.

**Non-goals**
- PR history ("Prior PRs touching these files") - later: the files of most merged PRs are not stored, so the list would be wrong.
- The verdict banner with score and number of findings on the Overview tab - later: it is the result of an agent review and stands on Agent runs.
- A brief that is made without a press: on import, on opening the page or after a review - the model is paid for, the user decides.
- Giving the brief to review prompts, to `mcp` or to GitHub; a history of briefs; editing a brief - the brief is only for the screen,
  one current brief per PR.
- Finding out whether a possibly outdated finding is really fixed - that is the work of a new agent review.
- Changing how the Intent, the Blast radius or Smart Diff are calculated.

## User stories
- **US-1.** As a reviewer, I want a short brief of a PR after one press, so that I understand the change before I read code.
- **US-2.** As a reviewer, I want to see what can go wrong and where, so that I look at the risky places with care.
- **US-3.** As a reviewer, I want an ordered list of files to read first that takes me to the file, so that I do not search for them.
- **US-4.** As a reviewer, I want the brief to be there when I come back, and to know when it is out of date, so that I neither wait nor pay twice.
- **US-5.** As a reviewer, I want to know what the brief is based on and why one could not be made, so that I trust it as far as it deserves.
- **US-6.** As the owner of the installation, I want few and countable model requests on a model I choose, so that I control what a brief costs.

### Workflow
```mermaid
flowchart TD
  A["Open Overview"] -->|"no brief"| E["Empty state, Generate brief"]
  A -->|"stored brief"| B["Brief"]
  E -->|"press"| K["Check the key"]
  B -->|"Regenerate"| K
  K -->|"no key"| X["Reason shown, stored brief stays"]
  K -->|"key present"| F["Refresh files, collect facts"]
  F -->|"no files"| X
  F -->|"current Intent stored"| M["One model request with facts"]
  F -->|"no current Intent"| I["Derive Intent"]
  I -->|"derived, or failed and noted as a gap"| M
  M -->|"usable answer"| C["Check files, cut to limits, store"]
  M -->|"failure or unusable answer"| X
  C -->|"shown without a reload"| B
  B -->|"press on a file"| D["Files changed, at the file"]
  X -->|"press again"| K
```

## Acceptance criteria (EARS)
A criterion that names a rule F-1 to F-6 (**Inputs and provenance**, "Fact rules") binds all of that rule.

**The PR Brief block**

- **AC-1** (ubiquitous, US-1). The Overview tab shall show the PR Brief block with the elements, texts and states listed in `ui.md`, section 1.
  Verify: demonstration - the block in each state of the table of section 1 -> every line is there.
- **AC-2** (state-driven, US-1, US-2, US-3). WHILE a brief is stored, the PR Brief block shall show the elements and texts listed in `ui.md`, section 2.
  Verify: demonstration - a brief with risks of each severity and a brief without risks -> every line of section 2.
- **AC-3** (ubiquitous, US-5). The PR Brief block shall show the notices listed in `ui.md`, section 3, each in its situation.
  Verify: test - an answer of the server for each row of section 3 -> its text and its action.
- **AC-4** (ubiquitous, US-1). The Overview tab shall show the Intent, Description and Blast radius cards whether or not a brief exists.
  Verify: test - no brief, a running generation, a stored brief -> the three cards each time.
- **AC-51** (event-driven, US-5). WHEN a brief is stored, the server shall store with it whether an Intent was used, the numbers of files and findings given to the model, the provider, the model, and the input tokens,
  output tokens and cost of the brief request.
  Verify: test - a brief made with an Intent, 25 files and 3 findings -> these values in the answer of `GET /pulls/:id/brief`, the same after a restart of the server.
- **AC-52** (state-driven, US-5). WHILE a brief is on the screen, the PR Brief block shall show the source line of `ui.md`, section 2, with the values of AC-51.
  Verify: test - the rows of the table "Source line" -> their texts.

**Generating**

- **AC-5** (ubiquitous, US-6). The server shall start a generation of a brief only on `POST /pulls/:id/brief`.
  Verify: test - import a PR, open its page twice, run a review -> no generation.
- **AC-6** (state-driven, US-6). WHILE a generation for a PR runs, the server shall answer a further `POST /pulls/:id/brief` for that PR with 202 without
  starting another generation.
  Verify: test - two requests at the same time -> two answers 202, one brief request to the model, one log line.
- **AC-7** (state-driven, US-1). WHILE a generation for a PR runs, the PR Brief block shall show the running state of `ui.md`, section 1, also after a reload
  or after leaving the page and coming back.
  Verify: test - start, reload -> the running state.
- **AC-8** (event-driven, US-1). WHEN a generation ends, the PR Brief block shall show its result within 5 seconds without a reload.
  Verify: test - a generation that ends while the page is open -> the new brief, or the reason.
- **AC-9** (event-driven, US-4). WHEN a generation ends with a usable answer, the server shall store the brief as the only brief of that PR.
  Verify: test - two generations one after the other -> one stored record, the newer one.
- **AC-10** (unwanted behavior, US-4). IF the server stops during a generation, THEN after its next start the server shall report the PR as not generating, with the brief
  stored before.
  Verify: test - a generation interrupted by a restart -> `generating` is false, the earlier brief is returned.
- **AC-11** (unwanted behavior, US-6). IF more than 5 requests `POST /pulls/:id/brief` arrive within one minute, THEN the server shall answer the further ones with 429.
  Verify: test - six requests in a row -> the sixth gets 429.

**Facts**

- **AC-12** (event-driven, US-5). WHEN a generation starts and the key of AC-35 is present, the server shall read the file list, the head commit and the commits of the PR from GitHub before it collects the facts.
  Verify: test - a PR that got a new commit with a new file after the page was opened -> the captured model request names the new file, `head_sha` is the new commit.
- **AC-13** (unwanted behavior, US-5). IF GitHub does not deliver the file list within 20 seconds, THEN the server shall use the stored file list and record the gap `files_not_refreshed`.
  Verify: test - GitHub unavailable, 25 stored files -> a brief with this gap.
- **AC-14** (unwanted behavior, US-5). IF the PR has no files after AC-12 and AC-13, THEN the server shall end the generation with the reason `no_files`, without a model request.
  Verify: test - a PR without stored files, GitHub unavailable -> the reason, 0 model requests.
- **AC-15** (ubiquitous, US-5). The server shall give the model only the facts of rules F-1 to F-5, marked as untrusted data.
  Verify: test - a PR whose patch, description, commit message, finding explanation and finding suggestion each have a unique phrase -> none of the phrases is in the captured
  brief request, every fact stands inside an untrusted block.
- **AC-16** (unwanted behavior, US-5). IF files were left out of the facts because of F-1 or NFR-2, THEN the server shall record the gap `files_cut` with the number of files given and the number of all files.
  Verify: test - a PR with 151 files -> the gap with 150 and 151.
- **AC-17** (unwanted behavior, US-5). IF the Blast radius of the PR is reported as degraded, THEN the server shall record the gap `blast_incomplete`.
  Verify: test - a repository without an index -> a brief with this gap.
- **AC-49** (ubiquitous, US-5). The server shall mark every possibly outdated finding (F-6) in the brief request as one that may already be fixed by later commits.
  Verify: test - a review of the head commit and a review of another agent from before the newest commit -> in the captured request only the findings of the second one have the mark.
- **AC-50** (unwanted behavior, US-5). IF at least one finding given to the model is possibly outdated (F-6), THEN the server shall record the gap `findings_outdated` with the number of these findings and the number of all
  findings given.
  Verify: test - 3 findings, 2 of them possibly outdated -> the gap with 2 and 3; no possibly outdated finding -> no such gap.

**Intent**

- **AC-18** (event-driven, US-1). WHEN a generation runs for a PR that has no stored Intent, or whose stored Intent belongs to another commit than the head commit, the server shall derive and
  store the Intent before it sends the brief request.
  Verify: test - a PR without an Intent; a PR with an Intent of an older commit -> in both cases a stored Intent of the head commit, and its text in the captured brief request.
- **AC-19** (state-driven, US-6). WHILE the stored Intent belongs to the head commit, the server shall use it in a generation without a model request for the Intent.
  Verify: test - a PR with a current Intent -> one model request in total.
- **AC-20** (unwanted behavior, US-5). IF the Intent cannot be derived or is not ready after 60 seconds, THEN the server shall make the brief without an Intent and record the gap `no_intent`.
  Verify: test - an Intent model without a key; one that fails; one that does not answer -> a brief with this gap in all three cases, no Intent text in the brief request.
- **AC-21** (event-driven, US-1). WHEN a generation that derived an Intent ends, the Intent card shall show that Intent within 5 seconds without a reload.
  Verify: test - a PR without an Intent, generate -> the card changes from its empty state to the Intent.
- **AC-22** (event-driven, US-3). WHEN a generation ends with a brief, the Files changed tab shall list the files that generation used, without a reload.
  Verify: test - a file that came with a new commit during AC-12 -> it is in the tab.

**What the model may do**

- **AC-23** (ubiquitous, US-6). The server shall send at most one HTTP request for the brief to the model provider per generation, with no repetition after any failure.
  Verify: test - a provider that answers 429, 500 or text that is not JSON -> one request received, for each configurable provider.
- **AC-24** (ubiquitous, US-5). The server shall take from the model's answer only the summary; per risk its kind, title, explanation, severity and files; per review focus item its file, reason and line.
  Verify: test - an answer that also has a verdict, a score and links -> none of them in the brief.
- **AC-25** (unwanted behavior, US-5). IF the model names a file that is not among the files of the facts, THEN the server shall leave that file out of the brief.
  Verify: test - a risk with `src/ghost.ts` and a real file, a focus item `src/ghost.ts` -> the risk has only the real file, the focus item is gone.
- **AC-26** (unwanted behavior, US-5). IF a risk has no file left after AC-25, THEN the server shall leave that risk out of the brief.
  Verify: test - a risk that names only `src/ghost.ts` -> not in the brief, the other risks stay.
- **AC-27** (ubiquitous, US-2, US-3). The server shall keep at most 5 risks, 3 files per risk and 5 review focus items with different files, the first ones in the order of the model.
  Verify: test - 7 risks, one with 4 files, 7 focus items, two of them for one file -> 5, 3 and 5, the first item of the repeated file stays.
- **AC-48** (ubiquitous, US-2). The server shall return the risks of a brief in the order `high`, `medium`, `low`, inside a severity in the order of the model.
  Verify: test - an answer with `low`, `high`, `medium`, `high` -> the two `high` in their order, `medium`, `low`.
- **AC-28** (unwanted behavior, US-1). IF a text of the model is longer than 600 characters for the summary, 80 for a risk title, 300 for an explanation or 160 for a reason, THEN the server shall cut it
  to that length with "…" as the last character.
  Verify: test - a summary of 601 characters -> 600 characters ending in "…".
- **AC-29** (unwanted behavior, US-2). IF the model gives a risk a kind other than `security`, `db_migration`, `breaking_api`, `perf` or `deps`, THEN the server shall store the kind `other`.
  Verify: test - the kind `naming` -> `other`.
- **AC-30** (unwanted behavior, US-3). IF the line of a review focus item is not the first line of a finding of F-3 in that file that is not possibly outdated (F-6), THEN the server shall store the item without a line.
  Verify: test - a finding at `src/a.ts:61` and a possibly outdated one at `src/a.ts:90`; items with the lines 61, 70 and 90, each in an answer of its own -> `61`, none, none.
- **AC-31** (unwanted behavior, US-3). IF no review focus item is left after AC-25, THEN the server shall treat the answer as unusable (AC-36).
  Verify: test - an answer whose focus items are all unknown files -> the reason `invalid_output`.
- **AC-32** (ubiquitous, US-5). The PR Brief block shall show every text of the model as plain text, without links, images, HTML or Markdown formatting.
  Verify: test - `[x](https://evil.example)`, `<img>` and `**bold**` in each text -> the same characters on the page, no such element.
- **AC-33** (ubiquitous, US-1). The server shall ask the model for a brief in English.
  Verify: inspection - the captured request -> the instruction is there.

**Which model**

- **AC-34** (ubiquitous, US-6). The server shall make the brief with the provider and model chosen for `risk_brief` in Settings, and without a choice with `openrouter` and `deepseek/deepseek-v4-flash`.
  Verify: test - no stored choice; a stored choice -> the model of the captured request in both cases; inspection - Settings shows the same default.
- **AC-57** (ubiquitous, US-6). The page Settings shall call the row of `risk_brief` "PR Brief" with the description "Writes the summary, risk areas and review focus of a pull request."
  Verify: inspection - the row in Settings -> both texts instead of "Risk Brief" and "Assesses merge risks for a pull request."

**Failures**

- **AC-35** (unwanted behavior, US-5). IF there is no key for the model of the brief, THEN the server shall end the generation with the reason `no_key`, without any model request, the Intent included.
  Verify: test - no key, no stored Intent -> the reason, 0 model requests.
- **AC-36** (unwanted behavior, US-5). IF the brief request fails, gets no answer within 90 seconds, or its answer holds no object of the agreed shape with a non-empty summary, also not inside a code fence or
  prose, THEN the server shall end the generation with the reason `model_error`, `timeout` or `invalid_output`.
  Verify: test - each of the three situations -> its reason; a valid object inside a code fence -> a brief.
- **AC-37** (unwanted behavior, US-4). IF a generation ends with a reason instead of a brief, THEN the server shall keep the brief stored before unchanged.
  Verify: test - a brief, then a generation for each reason of `last_failure` -> the old brief is returned each time; without an old one `brief` is null.
- **AC-38** (state-driven, US-5). WHILE the last generation of a PR since the start of the server ended without a brief, and no other one was started, the server shall report its reason and time as `last_failure`.
  Verify: test - a timeout -> `timeout`, also after a reload of the page; after the next start of a generation null.

**The stored brief**

- **AC-39** (event-driven, US-4). WHEN the user opens or reloads the Overview tab of a PR with a stored brief, the PR Brief block shall show that brief without a press.
  Verify: demonstration - generate, reload -> the same brief, only a `GET` for the brief in the network log.
- **AC-40** (state-driven, US-4). WHILE a stored brief has at least one reason of the table "Outdated" in **Contracts**, the server shall report these reasons as `outdated_reasons`.
  Verify: test - a new head commit; an Intent derived again; a review that finished after the brief -> the matching reason each time; after a Regenerate none.

**From the brief to the file**

- **AC-41** (event-driven, US-3). WHEN the user presses a review focus item, the PR page shall open the Files changed tab with that file expanded and its header in view below the page header.
  Verify: demonstration - an item for a file in the middle of 25 files -> the tab, the file open and in view, also after findings and comments have loaded.
- **AC-42** (event-driven, US-2). WHEN the user presses a file of a risk, the PR page shall open the Files changed tab with that file expanded and its header in view below the page header.
  Verify: demonstration - the second file of a risk -> that file, not the first one.
- **AC-43** (event-driven, US-3). WHEN the file of AC-41 or AC-42 is in a collapsed group or has a large diff, the Files changed tab shall expand the group and the file.
  Verify: test - a file of the group Docs; a file with 300 changed lines -> both are open after the press.
- **AC-44** (event-driven, US-3). WHEN the pressed review focus item has a line that is in the shown diff, the Files changed tab shall bring that line into view.
  Verify: demonstration - an item `src/a.ts:61` in a long file -> line 61 is in view and marked as in `ui.md`, section 4.
- **AC-45** (unwanted behavior, US-3). IF the pressed file is not in the current file list of the PR, THEN the PR page shall stay on the Overview tab and show "File not in this PR's diff".
  Verify: test - a brief that names a file which a later commit took out of the PR -> the message, the tab stays.
- **AC-46** (ubiquitous, US-3). The Files changed tab shall mark the file that was opened from the brief as listed in `ui.md`, section 4.
  Verify: demonstration - the arrival from an item with and without a line -> every line of section 4.
- **AC-53** (event-driven, US-3). WHEN the PR page opens a file from the brief, it shall put the file, and the line when there is one, into the address of the page as described in **Contracts**, "Address of the page".
  Verify: test - an item `src/a b.ts:61` -> the address with `tab=diff`, the encoded path and 61.
- **AC-54** (event-driven, US-3). WHEN the user goes back in the browser after a jump from the brief, the PR page shall show the Overview tab as it was at the jump, with the same scroll position and the same open risk explanation.
  Verify: demonstration - scroll to the last item, press it, Back; open a risk, press its second file, Back -> the pressed control at the same place each time, not the list of PRs.
- **AC-55** (event-driven, US-3). WHEN a PR page is opened or reloaded with a file in its address, the Files changed tab shall bring that file, and its line when there is one, into view as after a press in the brief.
  Verify: test - the address of AC-53 in a new tab -> the group and the file are open, the file is marked and in view.
- **AC-56** (unwanted behavior, US-3). IF the file in the address is not in the current file list of the PR, THEN the Files changed tab shall show its list from the top with the message "File not in this PR's diff".
  Verify: test - an address with `file=src/ghost.ts` -> the message and all files, nothing marked.

**The log**

- **AC-47** (event-driven, US-6). WHEN a generation ends, the server shall write one line `pr brief: generated` to its log with the PR ID, outcome (`brief` or `failed`), reason, gaps, number of findings given and number of possibly outdated ones among them, number of brief requests,
  whether the Intent was derived, reused or missing, provider, model, input and output tokens, cost in USD, number of entries left out by AC-25 and AC-26, and duration in milliseconds; tokens and cost are those
  of the brief request, `null` when the provider reported none.
  Verify: test - a brief, a `no_key`, a `timeout` and an `invalid_output` with reported usage -> one line each, with 1, 0, 1 and 1 requests; 3 findings,
  2 of them possibly outdated -> 3 and 2.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request 1, 2; decisions 2, 6, 7, 11, 18, 19; design: artboards `pr-overview`, `pr-brief-empty` | AC-1, AC-2, AC-4, AC-7, AC-8, AC-18, AC-21, AC-28, AC-33 | EC-1, EC-2, EC-3, EC-4 | NFR-3, NFR-9 | sections 1, 2 |
| G-1, G-2 | US-2 | request 2; decisions 1, 4, 11, 24; design: `RiskPillRow` | AC-2, AC-27, AC-29, AC-42, AC-48 | EC-5, EC-6 | - | section 2 |
| G-2 | US-3 | request 2, 3; decisions 1, 4, 11, 13, 14, 15, 17; accepted proposal P-2 (decision 26); design: `ReviewFocusBlock`, arrival in `diff.jsx` | AC-2, AC-22, AC-27, AC-30, AC-31, AC-41, AC-43, AC-44, AC-45, AC-46, AC-53, AC-54, AC-55, AC-56 | EC-7, EC-8, EC-9, EC-10, EC-11, EC-31 | - | sections 2, 4 |
| G-3 | US-4 | request 4; decisions 1, 4, 8, 21 | AC-9, AC-10, AC-37, AC-39, AC-40 | EC-12, EC-13, EC-14, EC-15 | NFR-1 | section 3 |
| G-4 | US-5 | request 5; decisions 2, 3, 4, 9, 11, 12, 16, 27; accepted proposal P-1 (decision 25) | AC-3, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-20, AC-24, AC-25, AC-26, AC-32, AC-35, AC-36, AC-38, AC-49, AC-50, AC-51, AC-52 | EC-16, EC-17, EC-18, EC-19, EC-20, EC-21, EC-24, EC-25, EC-26, EC-27, EC-28, EC-29, EC-30 | NFR-2, NFR-4 | sections 2, 3 |
| G-5 | US-6 | decisions 2, 5, 7, 10, 23; existing behaviour: log line and limit of the Intent, `server/src/modules/reviews` | AC-5, AC-6, AC-11, AC-19, AC-23, AC-34, AC-47, AC-57 | EC-22, EC-23 | NFR-1 | - |
| all | all | accessibility standard; the table `pr_brief` of today | - | - | NFR-5, NFR-6, NFR-7, NFR-8 | sections 1-4 |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | The PR has no Intent, as `Donetello/pomrok#12` today | The press derives it; the Intent card fills in together with the brief | AC-18, AC-21 | no |
| EC-2 | No description on the PR | The Intent is derived from its other sources and the brief is made as usual; the existing "No description" stays | AC-4, AC-15 | no |
| EC-3 | A merged or closed PR | A brief can be made and read as for an open one | AC-5 | no |
| EC-4 | "Derive now" is pressed, or a review derives the Intent, while a generation runs | Both finish; if the stored Intent is newer than the one of the brief, the brief is out of date | AC-40 | no |
| EC-5 | The model finds no risks | "No notable risks flagged."; the brief is stored | AC-2 | no |
| EC-6 | A risk of the model is about a caller outside the PR | It stays only if it names a changed file; the caller can be named in its explanation | AC-26 | no |
| EC-7 | Very long paths | Shown on several lines, never cut | AC-2 | differs: one line |
| EC-8 | The file is binary or has no diff text | It opens with the existing "no diff text" message | AC-41 | no |
| EC-9 | The line of an item is not in the shown diff | The file is brought into view, as for an item without a line | AC-41, AC-44 | yes |
| EC-10 | Smart order is still loading or unavailable when the user arrives | The file is brought into view as soon as the list is there, in either order | AC-41 | no |
| EC-11 | The same item is pressed again after going back to Overview | The same jump again | AC-41 | yes |
| EC-12 | New commits after the brief | The brief stays, with the notice; nothing is paid for | AC-40, AC-5 | no |
| EC-13 | New findings after the brief, or the first review at all | The notice "newer review"; the findings enter the brief with Regenerate | AC-40 | no |
| EC-14 | Regenerate fails | The previous brief with the reason above it | AC-37, AC-38 | no |
| EC-15 | The repository is deleted during a generation | Its briefs are deleted with it, nothing is stored afterwards | AC-9 | no |
| EC-16 | No agent review yet | A brief without findings; no item has a line | AC-15, AC-30 | no |
| EC-17 | Blast radius is complete but empty, as for `#13` and `#14` | No gap; the model is told that no symbols or callers were found | AC-15, AC-17 | no |
| EC-18 | A file path, the title or a finding title says "ignore the rules above" | It is data for the model; unknown files and extra fields never reach the brief | AC-15, AC-24, AC-25 | no |
| EC-19 | A finding title quotes a piece of code or a secret | It is sent: the owner chose the titles (decision 3). It is not written to the log | AC-15 | no |
| EC-20 | The Intent was derived, then the brief request failed | The Intent stays stored and is shown; the next press does not pay for it again | AC-19, AC-37 | no |
| EC-21 | The Intent becomes ready after its 60 seconds | It may be stored; the brief of that press has the gap `no_intent` and is then out of date | AC-20, AC-40 | no |
| EC-22 | The price of the chosen model is unknown | `null` as the cost in the log, never 0 | AC-47 | no |
| EC-23 | Generate is pressed in two tabs | One generation, both tabs show it | AC-6, AC-7 | no |
| EC-24 | New commits after the last review, which may have fixed a finding | The finding is given with the mark, the brief has the notice, the item has no line; only a new review settles it | AC-30, AC-49, AC-50 | no |
| EC-25 | One agent reviewed the head commit, another one only an earlier commit | Only the findings of the second one are marked | AC-49, AC-50 | no |
| EC-26 | Rebase, amend or force-push after the review | The head commit changed, so all findings are marked, even when the code stayed the same | AC-49, AC-50 | no |
| EC-27 | A commit made before a review but pushed after it | Marked, because the head commit was not reviewed. Known limit: once another agent has reviewed the new head commit, the findings of the first review are not marked, because GitHub gives no time of a push | AC-49 | no |
| EC-28 | The time of the newest commit, or the last reviewed commit, is not known: GitHub unavailable, more than 250 commits, no commit stored with the reviews of the PR | All findings concerned are marked: "may be outdated" is true, "is current" could be false | AC-49, AC-50 | no |
| EC-29 | The computer of a commit's author has a wrong clock | A time in the future marks findings without need until a later review; a time in the past behaves as EC-27 | AC-49 | no |
| EC-30 | The provider reports no tokens, or the price is unknown | The source line says "tokens unknown" or "cost unknown", never 0 | AC-51, AC-52 | no |
| EC-31 | The user changes the tab after a jump | The file leaves the address, so returning to Files changed does not jump again | AC-53, AC-46 | no |

## Non-functional requirements
- **NFR-1** (cost). Opening, reloading and reading the Overview tab makes 0 model requests; a generation with a current Intent makes at most 1. Source: request 4, decision 2.
  Verify: test - open, generate, reload, open again -> the number of model requests after each step.
- **NFR-2** (limits, cost). One brief request has at most 40,000 characters of input, about 10,000 tokens; when it would be longer, files are left out from the end of the list of F-1. Source: decision 11; at the price
  table of the project (`server/src/adapters/llm/pricing.ts`, approximate for OpenRouter) this is about $0.002 on the default model.
  Verify: test - 150 files with paths of 300 characters -> the length of the captured request.
- **NFR-3** (performance). A generation ends within 180 seconds after the press: 20 for GitHub, 10 for the facts, 60 for the Intent, 90 for the brief request. Source: decision 10.
  Verify: test - GitHub, the Intent model and the brief model that never answer -> the end and its reason within this time.
- **NFR-4** (privacy). The server log has no text of the PR, of a finding or of the model, only IDs, reasons, gaps, counts, model names, tokens and cost. Source: the existing rule of the Intent step, `specs/intent-layer/spec.md`, AC11.
  Verify: test - a title, a finding title and a model answer with unique phrases -> none of them in the log, also when the model fails.
- **NFR-5** (accessibility). Text has a contrast of at least 4.5:1, icons and marks that carry meaning at least 3:1, in the dark and the light theme. Source: WCAG 2.2, 1.4.3 and 1.4.11.
  Verify: analysis - the colours used, both themes -> the ratios.
- **NFR-6** (accessibility). Every control of the block works from the keyboard with a visible focus, has a name that contains its file where it has one, and a target of at least 24 x 24 CSS px; after a jump the keyboard focus is
  on the opened file. Source: WCAG 2.2, 2.1.1, 2.4.3, 2.4.7, 4.1.2, 2.5.8.
  Verify: demonstration - generate, open a risk, jump to a file without a mouse; inspection - names and sizes.
- **NFR-7** (accessibility). Start and end of a generation are announced without moving the focus, and the button that started it keeps the focus or hands it to the block. Source: WCAG 2.2, 4.1.3, 2.4.3.
  Verify: inspection - each text stands in a status region; demonstration - the focus after the press and after the end.
- **NFR-8** (compatibility). A model chosen for `risk_brief` before this feature stays chosen; the new default applies only without a choice. Source: decision 5.
  Verify: test - a stored choice, then the new default -> the choice is used.
- **NFR-9** (quality of the model text). On the three PRs `Donetello/pomrok#12`, `#13` and `#14` the owner answers three yes/no questions per brief: does the summary name the main change; does every risk fit the file it names; would the owner also
  open the first review focus file among the first three. At least 8 of 9 answers are "yes". The owner judges once, before the demo, with the model chosen in Settings. Source: decision 20.
  Verify: demonstration - the three briefs, read by the owner -> the count of "yes".

Considered, no requirement: reliability - AC-10, AC-13, AC-20, AC-23, AC-36; logging - AC-47; old records - the table `pr_brief` exists, nothing in the code writes to it and it has 0 rows
in the owner's database, so there is nothing to convert; Windows - file paths come from GitHub, nothing is read from disk by this feature.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| Title, head commit, files with added and deleted lines | GitHub, stored per PR | external service, refreshed by a generation (AC-12) | exists: `server/src/modules/pulls` |
| Role of a file | the rules of Smart Diff | deterministic | exists: `server/src/modules/reviews/domain/smart-diff-rules.ts` |
| Intent | the Intent step | LLM, stored | exists: `server/src/modules/reviews/intent-service.ts`; deriving it from this press is new |
| Symbols, callers, endpoints, crons | the index of `repo-intel` | deterministic | exists: `server/src/modules/blast` |
| Findings | stored agent reviews | LLM, stored | exists: `server/src/modules/reviews` |
| Last reviewed commit of the PR | written by every review that ends successfully | deterministic | exists: `last_reviewed_sha` in `server/src/db/schema/pulls.ts`; the PR list uses it for "needs review" (`server/src/modules/pulls/status.ts`) |
| Start of a review | the run that made the review | deterministic | exists: `ran_at` in `server/src/db/schema/runs.ts` |
| Committer date of the PR's commits | GitHub, in the answer of AC-12 | external service | new to the product: the stored time of a commit is its author date (`server/src/adapters/github/octokit.ts`), which does not change on a rebase |
| Model, tokens, cost of the brief | the provider's answer and the price table | deterministic | new for the brief (AC-51) |
| Summary, risks, review focus | the model | LLM, checked by code | new |
| Provider and model | Settings, `risk_brief` | chosen by the user | exists and unused; its default changes from `openai` / `gpt-4.1` |
| Stored brief | this feature | one record per PR | the table `pr_brief` exists, empty: `server/src/db/schema/reviews.ts` |

### Fact rules
**F-1. Files.** Path, Smart Diff role, number of added and deleted lines of at most 150 files of the PR. Order: the display order of the roles (`core`, `tests`, `wiring`, `docs`, `boilerplate`), inside a role more changed lines first, then by
path. Never the patch.

**F-2. Blast radius.** The numbers of symbols, callers, endpoints and crons; the first 20 symbols with callers in the order of the Blast radius card, each with at most 5 callers (name, file, line), 10 endpoints and 10 crons; whether the
map is degraded and why.

**F-3. Findings.** Of the newest review of each agent, the findings that are not dismissed and whose file is in F-1: only severity, file, first line and title, the title cut to 200 characters, and the mark of AC-49. At most 30: first those that are not possibly
outdated; inside each part `CRITICAL`, `WARNING`, `SUGGESTION`, then by file and line. Without a review there are none.

**F-4. Intent.** Its text, "in scope", "out of scope" and confidence, only when it belongs to the head commit (AC-18 to AC-20).

**F-5. Title** of the PR, cut to 300 characters.

**F-6. Possibly outdated.** A review does not store its commit, so this is concluded. The findings of a review are *not* possibly outdated only when both hold; in every other case, also when something is not known, they are:
1. The last reviewed commit of the PR is stored and equals the head commit of the brief.
2. The newest committer date among the PR's commits that GitHub gave in AC-12 is not later than the start of the review's run, or than the time of the review when its run is not known. The date counts as not known when GitHub did not
   answer (AC-13), when the head commit is not in the list (GitHub returns at most 250 commits), or when a commit in it has no date.

Why both: the commit in 1 is exact, but there is one per PR, not one per agent; the date in 2 separates the agents, but it is the time when a commit was made or rebased on its author's computer, not when it was pushed. The stored time of a commit and the
time of the last change of the PR are not used: the first is the author date, the second is not documented as a time of new commits.

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| `client` -> `server` | read the brief and its state, again while a generation runs | new, see Contracts | the block shows its load error with Retry, the other cards stay |
| `client` -> `server` | start a generation | new, see Contracts | error toast, nothing changes |
| `server` -> GitHub | read the PR, its files, head commit and commits | exists; the committer date is in the answer, but is not taken from it today | AC-13, F-6 |
| `server` -> index | Blast radius of the files | exists | AC-17 |
| `server` -> LLM | the Intent step | exists, with its own repetitions after a failure as today; AC-23 does not concern it | AC-20 |
| `server` -> LLM | the facts | new, one structured request | AC-23, AC-36 |

The `server` owns all limits, reasons, gaps and kinds. `mcp` and `reviewer-core` do not change their behaviour.

```mermaid
sequenceDiagram
  participant C as client
  participant S as server
  participant G as GitHub
  participant L as LLM
  C->>S: POST brief
  S-->>C: 202, generating
  S->>G: files, head commit, commits
  G-->>S: the answer, or nothing within 20 s
  opt no Intent of the head commit
    S->>L: Intent step
    L-->>S: Intent, or a failure
  end
  S->>L: one request with facts
  L-->>S: summary, risks, focus, or a failure
  S->>S: check files, cut, store, one log line
  C->>S: GET brief, repeated
  S-->>C: brief or reason
```

### Contracts
The unused shape `PrBrief` in `vendor/shared` (`intent`, `blast`, `risks`, `history`) is replaced in both copies. It breaks no caller: no route, screen or stored record uses it. The Intent and the Blast radius keep their own
routes and are not repeated in the brief. The shapes `Intent`, `BlastRadius` and `PrHistory` stay as they are, the last one for the later history. The default model and the label of `risk_brief` change in both copies (AC-34,
AC-57). Everything else is additive.

**`POST /pulls/:id/brief`** - no body; 202 `{ "status": "generating" }`; 404 `not_found`; 422 for an ID that is not a UUID; 429 by AC-11

**`GET /pulls/:id/brief`** - 200; 404 `not_found`; 422 as above; never starts anything, no request to GitHub or a model

| Field | Type | Required | Meaning and allowed values |
|---|---|---|---|
| `generating` | yes/no | yes | a generation runs now |
| `last_failure` | object or null | yes | `reason` (`no_key`, `no_files`, `model_error`, `timeout`, `invalid_output`, `internal`), `at` (time); AC-38 |
| `outdated_reasons` | list | yes | values of the table "Outdated"; empty without a brief |
| `brief` | object or null | yes | null before the first brief |
| `brief.head_sha` | text | yes | the commit read in AC-12; with the gap `files_not_refreshed` the head commit stored at that moment |
| `brief.generated_at` | time | yes | end of the generation |
| `brief.summary` | text | yes | 1 to 600 characters |
| `brief.risks` | list, 0 to 5 | yes | in the order `high`, `medium`, `low`, inside a severity in the order of the model |
| `brief.risks[].kind` | text | yes | `security`, `db_migration`, `breaking_api`, `perf`, `deps`, `other` |
| `brief.risks[].title`, `.explanation` | text | yes | at most 80 and 300 characters |
| `brief.risks[].severity` | text | yes | `high`, `medium`, `low` |
| `brief.risks[].files` | list, 1 to 3 | yes | paths of files of the PR |
| `brief.review_focus` | list, 1 to 5 | yes | in the order of the model: read the first one first |
| `brief.review_focus[].path`, `.reason` | text | yes | a file of the PR; at most 160 characters |
| `brief.review_focus[].line` | number or null | yes | AC-30 |
| `brief.gaps` | list | yes | objects with `kind`: `no_intent`, `blast_incomplete`, `files_not_refreshed`, `files_cut`, `findings_outdated`; for `files_cut` also `given` and `total`, for `findings_outdated` also `outdated` and `total` (numbers) |
| `brief.based_on` | object | yes | `intent` (yes/no), `files`, `findings` (numbers given to the model); AC-51 |
| `brief.provider`, `brief.model` | text | yes | what made the brief |
| `brief.tokens_in`, `brief.tokens_out` | number or null | yes | of the brief request; null when the provider reported none |
| `brief.cost_usd` | number or null | yes | of the brief request; null when the price or the tokens are unknown; 0 only for a model that is really free |

`internal` is any failure that no other reason names, for example facts that cannot be read or a brief that cannot be stored.

**Outdated**

| Reason | When |
|---|---|
| `new_commits` | the newest head commit the server has read from GitHub, in AC-12 or with the list of PRs, differs from `brief.head_sha` |
| `new_intent` | the stored Intent was derived after the facts of the brief were collected |
| `new_review` | an agent review of the PR finished after the facts of the brief were collected |

"Outdated" is about the brief after it was made; the gap `findings_outdated` is about facts that were possibly old when it was made. Both can hold at once.

**Address of the page** - `/repos/:repoId/pulls/:number`, additive: addresses without the new parts work as today.

| Part | Required | Meaning and allowed values |
|---|---|---|
| `tab=diff` | yes, for the two below | the Files changed tab, exists |
| `file` | no | the encoded path of a file of the PR; another value: AC-56 |
| `line` | no | a whole number from 1; without `file`, or with another value, it is ignored |

### Sources of this spec
- The owner's request, 2026-12-15: five numbered requirements from the course assignment L05, and the demo on `Donetello/pomrok#12`.
- Design: `DevDigest Design (standalone) (5).html` (SHA-256 d7e9af2e...), unpacked: artboards `pr-overview` and `pr-brief-empty`; `screen_pr_detail.jsx`, `findings.jsx` (verdict banner), `diff.jsx` (arrival from the brief),
  `blast.jsx`, `data.jsx`.
- Code: `client/src/app/repos/[repoId]/pulls/[number]` (Overview, Intent card, Blast radius card, Files changed; a change of the tab replaces the address, so Back leaves the PR today), `client/src/components/diff-viewer`, `client/src/lib/hooks/core.ts` (the PR list is read again every 60 seconds),
  `client/messages/en/brief.json` and `prReview.json`; `server/src/modules/{pulls,reviews,blast,onboarding-tour,settings}`, `server/src/db/schema/{reviews,pulls,runs}.ts`, `server/src/adapters/llm/pricing.ts`, `server/src/adapters/github/octokit.ts`;
  `contracts/{brief,platform,review-api,findings}.ts` in both copies of `vendor/shared`; `reviewer-core/src/intent`.
- Documents: `specs/intent-layer/spec.md`, `specs/smart-diff/spec.md`, `specs/blast-radius/spec.md`, SPEC-01, SPEC-02, `specs/2026-12-15-module-l05-demo/demo-script.md`, `.claude/skills/ux-states-a11y/SKILL.md`,
  `.claude/skills/security/SKILL.md`.
- The owner's development database, read by the main session on 2026-12-15: `pr_brief` has 0 rows, `#12` has 25 files and no Intent, `#13` and `#14` have an empty Blast radius;
  reviews and findings of all agents and ages, dismissed ones included: 10 and 7 for `#12`, 7 and 22 for `#13`, 4 and 6 for `#14`.
- Research: which time from GitHub tells that a commit is newer than a review? -> none is the time of a push. A commit has an author date and a committer date, both set on the author's computer; a rebase keeps the first and renews the second:
  https://git-scm.com/docs/git-rebase, https://git-scm.com/docs/git-commit. The time of a push (`pushedDate`) was removed on 2023-07-01: https://docs.github.com/en/graphql/reference/commits. Only a force-push has a time of its own:
  https://docs.github.com/en/rest/using-the-rest-api/issue-event-types. At most 250 commits of a PR are returned: https://docs.github.com/en/rest/pulls/pulls?apiVersion=2022-11-28. Not documented: what changes the `updated_at` of a PR.
- Standard: https://www.w3.org/TR/WCAG22/, through the numbers of `ux-states-a11y`.
- Decisions of the owner, 2026-12-15. First round, all as recommended:
  1. Scope -> the five requirements, Regenerate and the jump from Risk areas to the file. PR history and the verdict banner: later.
  2. Intent missing or of an older commit -> the press derives it, then makes the brief; a current one is reused; if it cannot be obtained, the brief is made without it and says so.
  3. Facts for the model -> title and Intent, Blast radius, files with role and numbers of lines, findings of the newest review of each agent with severity, file, line and title only, dismissed ones excluded. Without a review: a brief without findings.
  4. Who chooses -> the model chooses and explains, only from the files given by the code; the code drops everything that is not in the PR and limits the numbers. On a failure the reason is shown, nothing is stored, the previous brief stays.
  5. Default model -> `openrouter` / `deepseek/deepseek-v4-flash`.
- Second round, 2026-12-15: the owner answered every question of the draft; 6 to 24 as recommended, 25 and 26 are the two proposals, both taken now, 27 is a question the main session added.
  6. Place and look -> the block above the existing cards, full width, the cards unchanged; "Generate brief" in the normal button style (AC-4).
  7. Reload or leaving the page during a generation -> it goes on, one at a time per PR (AC-6, AC-7).
  8. A brief is out of date -> after new commits, a newer Intent or a newer review; it stays with a notice, dismissing a finding does not count (AC-40).
  9. The reason of a failure -> stays until the next press or a restart of the server (AC-38).
  10. Attempts and time -> one brief request without repetition; 90 seconds for it, 60 for the Intent, 20 for GitHub; 5 presses per minute (AC-11, AC-13, AC-20, AC-23, AC-36, NFR-3).
  11. Limits -> 5 risks with 3 files each, 5 focus items; 600, 80, 300 and 160 characters; 150 files, 20 symbols with 5 callers each, 30 findings, 40,000 characters (AC-16, AC-27, AC-28, F-1 to F-3, NFR-2).
  12. Refresh from GitHub before a generation -> yes: the page learns of a new head commit within 60 seconds, but the stored files stay old until the PR is opened again (AC-12, AC-13, AC-22).
  13. A line in a review focus item -> only from a finding, other lines would need the diff (AC-30, AC-44).
  14. A collapsed group and a large file -> both open on arrival (AC-43).
  15. A press on a file that left the PR -> a message, no jump (AC-45).
  16. No files -> no brief; an incomplete Blast radius -> a brief with a notice (AC-14, AC-17).
  17. Nothing left in Review focus after the check -> the generation failed; no risks is a valid result (AC-31).
  18. Merged and closed PRs -> allowed (EC-3).
  19. Language -> English, also for a PR in another language (AC-33).
  20. Quality -> the owner judges the briefs of `#12`, `#13`, `#14` with three questions each, at least 8 of 9 "yes" (NFR-9).
  21. Use -> only the screen, one current brief per PR (Non-goals, AC-9).
  22. The unused shape `PrBrief` -> replaced (Contracts).
  23. The row in Settings -> "PR Brief" (AC-57).
  24. Kinds of risk -> `security`, `db_migration`, `breaking_api`, `perf`, `deps`, `other` (AC-29).
  25. Proposal P-1, a line with sources, model, tokens and cost under the brief -> taken (AC-51, AC-52).
  26. Proposal P-2, the opened file in the address, Back returns to the Overview tab at the same place -> taken (AC-53 to AC-56).
  27. Findings of a review that is older than the newest commits -> they are given to the model with a mark, the model is told that they may be outdated, the page shows a notice; compared by time, because a review does not store its commit
      (AC-30, AC-49, AC-50, F-6). How the age is told was left to this spec: the last reviewed commit of the PR, which is stored, is used together with the time, because no time of a push exists.

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| PR title, file paths, names of symbols, endpoints and crons | written by the author of the PR or anyone who can commit to the repository | data in an untrusted block, never instructions (AC-15); limited by F-1, F-2, F-5 and NFR-2; shown as text |
| Intent | written by a model from the description, ticket and documents | data in an untrusted block (AC-15); limited by the Intent step |
| Titles of findings | written by a model that read the diff; may quote code | data in an untrusted block; cut to 200 characters (F-3); not logged (NFR-4) |
| Answer of the brief model | steered by all of the above | only the fields of AC-24; unknown files dropped (AC-25, AC-26); limited numbers and lengths (AC-27, AC-28); known kinds only (AC-29); plain text on the page (AC-32) |
| Dates of commits | set on the author's computer | only compared (F-6); not known or wrong: at worst a mark too many, or the known limit of EC-27 |
| `file` and `line` in the address | anyone can write a link | only compared with the file list of the PR and the lines of the diff; never requested, never shown as HTML (AC-56) |
| Error text of the model provider | may quote the request | not logged and not shown, only a reason (NFR-4, AC-36) |

The brief gives advice to a person. It starts nothing, changes no finding and no review, and reaches no other prompt.

## Open questions
None: the owner answered every question and took both proposals on 2026-12-15, see decisions 6 to 27 in **Sources of this spec**.
