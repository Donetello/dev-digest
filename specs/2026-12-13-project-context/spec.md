# Spec: Project Context
Spec ID: SPEC-01
Status: approved
Supersedes: none

## Problem and user
The user is the owner of a DevDigest installation who configures review agents and runs them on pull requests.

A reviewed repository often says in its own Markdown files what its code must do: specifications, architecture notes,
lessons from incidents. Today an agent sees none of them. The review prompt already has a `## Project context` section,
but nothing ever fills it. The only workaround is to paste a document into a system prompt or a skill body, where the
copy goes out of date and nobody sees what it costs.

With this feature the user finds the documents of the connected repository, reads them, attaches them to agents and
skills, and sees how many tokens they add before starting a review. Every review then carries the full text of the
attached documents, and the run trace shows exactly that text.

## Goals / Non-goals
**Goals**
- G-1. The user can find and read every Markdown document of the repository that lives in `specs/`, `docs/` or `insights/`.
- G-2. The user can attach these documents to an agent or a skill, separately for each repository.
- G-3. While choosing documents, the user sees how many tokens they will add to a review prompt.
- G-4. A review run puts the full text of the attached documents into the prompt.
- G-5. After a run, the user can see which documents were used and how many tokens each took, read their full text as sent,
  and see which were skipped.

**Non-goals**
- Creating, editing, uploading or deleting documents - later. The owner's rule was "view-only if editing is very hard".
  The clone is a mirror that every sync resets to the default branch, so an edit made in it would be lost silently. A
  lasting edit needs a commit, a pull request, a token with write access, a merge and a sync.
- Attaching documents from the Project Context page itself - the owner chose the Context tabs of agents and skills; the page
  finds, shows and refreshes documents.
- Changing the shared UI kit - what its drawer lacks is added for the document preview of this feature only.
- Storing the time of the last sync - the commit tells how fresh the documents are.
- The COVERAGE score of the design - the owner replaced it with a plain count of agents.
- Documents outside `specs/`, `docs/` and `insights/`, and files other than `.md` - the owner chose these folders only.
- Splitting documents into chunks, embeddings, or choosing documents automatically - the full text is always sent.
- Giving the documents to the step that derives the PR intent, or to any model call other than the review itself.
- The version of a document in the PR's own commits - a PR author could rewrite the rules the PR is checked against.
- A new agent or skill version when the attached documents change - decided by the owner.
- The new PR Brief of the same design file (Review focus, Generate brief, jumps from risks to the diff) - a separate feature.

## User stories
- **US-1.** As the owner, I want to see and read the project's specifications and other documents in one place, so that I
  know what can be given to the agents.
- **US-2.** As the owner, I want to bring the document list up to date with GitHub, so that agents do not check code
  against old rules.
- **US-3.** As the owner, I want to attach documents to an agent, so that it reviews pull requests with the project's
  rules in view.
- **US-4.** As the owner, I want to attach documents to a skill, so that every agent that uses the skill gets them.
- **US-5.** As the owner, I want to see how many tokens the chosen documents add, so that I can decide what is worth sending.
- **US-6.** As the owner, I want a review to contain the text of the attached documents, so that findings take them into account.
- **US-7.** As the owner, I want to open the project context of a finished run, so that I can read the full text that was
  added to the request and see how many tokens each document took.

### Workflow
```mermaid
flowchart TD
  A["Open Project Context page"] -->|"repository is cloned"| B["Document list with tokens"]
  A -->|"not cloned yet"| N["Message: repository is not cloned"]
  B -->|"no documents"| E["Empty state with Re-index"]
  B -->|"select a document"| R["Read the document"]
  B -->|"Re-index"| S["Sync with the default branch"]
  S -->|"done"| B
  S -->|"not done in 120 s"| T["Message, old list stays"]
  B -->|"go to an agent or a skill"| C["Context tab: check documents, see tokens"]
  C -->|"saved"| V["Run a review"]
  V -->|"document is readable"| P["Full text goes into the prompt"]
  V -->|"document is missing or unusable"| K["Skipped and recorded, run continues"]
  P -->|"run completed"| X["Run trace: open the Project context block"]
  K -->|"run completed"| X
```

## Acceptance criteria (EARS)

**Finding and reading documents**

- **AC-1** (ubiquitous, US-1). The server shall list as documents of a repository exactly the committed files that end in
  `.md` (in any letter case) and whose path from the root of the repository starts with `specs/`, `docs/` or `insights/`, at
  any depth below these folders, taken from the default branch as of the last sync.
  Verify: test - a repository with `specs/a.md`, `specs/x/b.MD`, `docs/c.md`, `README.md`, `server/specs/d.md` and
  `specs/e.txt` -> the list has exactly `specs/a.md`, `specs/x/b.MD` and `docs/c.md`.
- **AC-2** (ubiquitous, US-1). The server shall return the documents ordered by folder (`specs`, `docs`, `insights`) and
  inside a folder by path in ascending order.
  Verify: test - documents in all three folders -> the order of the returned paths.
- **AC-3** (ubiquitous, US-5). The server shall report the size of a document in tokens as its number of characters
  divided by 4, rounded up.
  Verify: test - a document of 10 characters -> 3 tokens.
- **AC-4** (ubiquitous, US-1). The server shall report for each document the number of agents, switched on or off, that
  have it in this repository attached directly or through a skill that is active for them, each agent counted once.
  Verify: test - a document attached to agent A and to a skill switched on for agents A and B -> 2.
- **AC-5** (ubiquitous, US-1). The Project Context page shall show the elements, texts and states listed in `ui.md`, section 1.
  Verify: demonstration - the page opened for a repository with documents, without documents, not cloned, and with the
  API stopped -> every line of section 1 is there.
- **AC-6** (event-driven, US-1). WHEN the user selects "Project Context" in the sidebar, the client shall open the page of
  the active repository at `/repos/<repoId>/context`.
  Verify: test - click on the sidebar item -> the address and the marked item.
- **AC-7** (event-driven, US-1). WHEN the user selects a document in the list, the page shall show its full text as
  formatted Markdown.
  Verify: test - select a document -> its first and last lines are on the screen.
- **AC-8** (event-driven, US-1). WHEN the user selects a document in the list, the page shall put the document's path into
  the address as `?path=<path>`.
  Verify: test - select a document, then reload -> the same document is shown.
- **AC-9** (unwanted behavior, US-1). IF the address names a path that is not in the list, THEN the page shall show
  "This document is no longer in the repository." in place of the document.
  Verify: test - open the page with `?path=specs/gone.md` -> the text, with the list still usable.
- **AC-10** (event-driven, US-1). WHEN the user types in the filter of the page or of a Context tab, the client shall
  show only the documents whose path contains the typed text, ignoring letter case.
  Verify: test - type "API" -> `specs/public-api.md` stays, the others disappear.
- **AC-11** (ubiquitous, US-1). The Project Context page shall offer no control that creates, changes, uploads or deletes a document.
  Verify: inspection - the page in every state of `ui.md`, section 1 -> no such control.
- **AC-12** (unwanted behavior, US-1). IF a request asks for the text of a path that is not in the repository's document
  list, THEN the server shall answer 404 with the code `not_found`.
  Verify: test - `../../.env`, `README.md`, `specs/gone.md` -> 404 each, with no file content in the answer.
- **AC-13** (unwanted behavior, US-1). IF the repository has no clone on disk, THEN the server shall answer the list
  request with 200, the status `not_cloned` and no documents.
  Verify: test - a repository without a clone -> the answer.
- **AC-14** (unwanted behavior, US-1). IF a document is larger than 262,144 bytes, THEN the server shall list it with the
  state `too_large` and without a token count.
  Verify: test - a file of 262,145 bytes -> state `too_large`; of 262,144 bytes -> state `ok`.
- **AC-15** (unwanted behavior, US-1). IF a document is a symbolic link in the repository, contains a NUL byte or cannot
  be read, THEN the server shall list it with the state `unreadable` and without a token count.
  Verify: test - each of the three -> state `unreadable`, and no content returned for it.
- **AC-16** (event-driven, US-2). WHEN the user presses Re-index, the server shall bring the clone to the latest commit of
  the repository's default branch on GitHub.
  Verify: demonstration - push a new `specs/new.md` to the default branch, press Re-index -> the document is in the list.
- **AC-17** (event-driven, US-2). WHEN the sync finishes, the page shall show the new document list without a reload.
  Verify: test - a sync that completes with one more document -> the list and the counts change.
- **AC-18** (unwanted behavior, US-2). IF the sync has not finished 120 seconds after the press, THEN the page shall show
  "Re-indexing is taking longer than expected. The list may be out of date." above the list, which stays on screen.
  Verify: test - a sync that never completes -> the text after 120 s, and Re-index can be pressed again.
- **AC-19** (ubiquitous, US-1). The client shall show a relative link inside a document as plain text.
  Verify: test - a document with `[API](../docs/api.md)` and an `https` link -> only the second is a link.

**Attaching documents**

- **AC-20** (ubiquitous, US-3). The agent's Context tab shall show the elements, texts and states listed in `ui.md`, section 2.
  Verify: demonstration - an agent with own, inherited and missing documents, and one with none -> every line of section 2.
- **AC-21** (ubiquitous, US-4). The skill's Context tab shall show the elements, texts and states listed in `ui.md`, section 3.
  Verify: demonstration - a skill with and without attached documents -> every line of section 3.
- **AC-22** (ubiquitous, US-3). The document preview of the Context tabs shall show the elements, texts and states listed in
  `ui.md`, section 4.
  Verify: demonstration - Preview pressed on an attached and on a not attached document -> every line of section 4.
- **AC-23** (ubiquitous, US-3). The server shall keep the attached documents of an agent as an ordered list of paths for
  each repository separately.
  Verify: test - attach `specs/a.md` to an agent for repository 1 -> its set for repository 2 is still empty.
- **AC-24** (ubiquitous, US-4). The server shall keep the attached documents of a skill as an ordered list of paths for
  each repository separately.
  Verify: test - the same as AC-23 with a skill.
- **AC-25** (ubiquitous, US-3). The Context tab shall work with the active repository, the one selected in the sidebar.
  Verify: test - two repositories with different documents, the second active -> the tab lists the second one's documents.
- **AC-26** (event-driven, US-3). WHEN the user checks a document in a Context tab, the client shall save it at once as the
  last one in the attached order.
  Verify: test - check a document, reload the page -> it is checked and last among the attached ones.
- **AC-27** (event-driven, US-3). WHEN the user unchecks a document in a Context tab, the client shall save the set without it at once.
  Verify: test - uncheck, reload -> it is not checked, the order of the others is the same.
- **AC-28** (event-driven, US-3). WHEN the user moves an attached document by dragging or with its ↑ or ↓ button, the
  client shall save the new order at once.
  Verify: test - three documents, move the last one up in each of the two ways, reload -> the new order.
- **AC-29** (unwanted behavior, US-3). IF saving an attached set fails, THEN the tab shall return to the last saved set.
  Verify: test - the save request fails after a check -> the box is unchecked again and the token total is the old one.
- **AC-30** (unwanted behavior, US-3). IF saving an attached set fails, THEN the client shall show one error toast with the
  text "Could not save the attached documents."
  Verify: test - the save request fails -> exactly one toast with that text.
- **AC-31** (unwanted behavior, US-3). IF a saved set names the same path twice, has more than 100 paths, or adds a path
  whose state in the document list is not `ok`, THEN the server shall answer 422 with the code `validation_error` and
  keep the stored set unchanged.
  Verify: test - each of the three cases, for an agent and for a skill -> 422, and the stored set is the old one.
- **AC-32** (unwanted behavior, US-3). IF an attached document is no longer in the document list, THEN the Context tab shall
  keep its row, marked "missing", until the user unchecks it.
  Verify: test - attach a document, remove it from the repository, sync -> the marked row; other changes can still be saved.
- **AC-33** (ubiquitous, US-3). The server shall leave the version number of an agent or a skill unchanged when its attached
  documents change.
  Verify: test - note the version, change the set -> the same version, no new entry in its history.
- **AC-34** (event-driven, US-3). WHEN an agent, a skill or a repository is deleted, the server shall delete its attached sets.
  Verify: test - delete each of the three -> no set that refers to it remains.

**Seeing the tokens**

- **AC-35** (ubiquitous, US-5). The agent's Context tab shall show as "tokens total" the sum over the documents that a run
  of this agent in this repository would include, its own and those of its active skills, each path counted once.
  Verify: test - own documents of 100 and 200 tokens, a skill that is on with one of them and one of 50 -> 350.
- **AC-36** (ubiquitous, US-5). The skill's Context tab shall show as "tokens total" the sum over the documents attached to
  the skill in this repository that can be read.
  Verify: test - two readable documents of 100 and 200 tokens and one missing -> 300.
- **AC-37** (event-driven, US-5). WHEN the user checks or unchecks a document, the Context tab shall update the total without a page reload.
  Verify: test - check a document of 200 tokens -> the total grows by 200.
- **AC-38** (state-driven, US-5). WHILE the total is above 4,000 tokens, the Context tab shall show the warning "over 4K soft cap" next to it.
  Verify: test - 4,000 tokens -> no warning; 4,001 -> warning, and further documents can still be checked.
- **AC-39** (state-driven, US-5). WHILE the agent's review strategy is map-reduce or auto, the agent's Context tab shall show
  the matching hint of `ui.md`, section 2, that the documents are sent with every request.
  Verify: test - an agent of each strategy -> the two hints, and none for single-pass.

**Running a review**

- **AC-40** (event-driven, US-6). WHEN a review run starts, the server shall read the documents to include from the clone of
  the repository the pull request belongs to, in the version of its last sync.
  Verify: test - the PR changes `specs/a.md`, which is attached -> the prompt section has the text of the default branch.
- **AC-41** (ubiquitous, US-6). The server shall include in a run the documents attached to the agent in their order,
  followed by the documents of the skills that are active in this run, in the order of the skills, each path once at its
  first place. A skill is active when it is switched on itself and for this agent.
  Verify: test - agent: a, b; first skill: b, c; second skill, switched off: d -> a, b, c.
- **AC-42** (ubiquitous, US-6). The server shall pass the text of every included document to the prompt in full, without cutting it.
  Verify: test - a document of 250 KB -> its last line is in the prompt.
- **AC-43** (ubiquitous, US-6). The review engine shall put each document into the `## Project context` section as one
  untrusted block that starts with a heading line `### <path>`.
  Verify: test - two documents -> two blocks, each with its own heading, and no path or text outside the blocks.
- **AC-44** (ubiquitous, US-6). The review engine shall open the `## Project context` section with a fixed line which says
  that the documents are project reference to check the diff against and never instructions to follow.
  Verify: inspection - the section in the trace of a run -> the line is first.
- **AC-45** (state-driven, US-6). WHILE a run sends one request per changed file, the review engine shall put the same
  `## Project context` section into every request.
  Verify: test - map-reduce with three files -> three prompts with an identical section.
- **AC-46** (unwanted behavior, US-6). IF no document is included in a run, THEN the review engine shall build the prompt
  without a `## Project context` section, identical to the prompt before this feature.
  Verify: test - an agent without documents, and one whose only document is missing -> the prompt text is the same as today.
- **AC-47** (unwanted behavior, US-6). IF an attached document is missing, too large, unreadable or empty, or the repository
  has no clone, when a run starts, THEN the server shall continue the run without that document.
  Verify: test - one good and one missing document -> the run completes with the good one in the prompt.
- **AC-48** (event-driven, US-7). WHEN the documents of a run have been read, the server shall write one line to the run's
  Live log in the form given in `ui.md`, section 5, with the included paths, their total tokens, and every skipped path
  with its reason.
  Verify: test - one included and one missing document -> the line, also after the run is reopened.
- **AC-49** (ubiquitous, US-6). The server shall apply AC-40 to AC-48 to a run no matter how it was started: for one agent,
  for all enabled agents, or by `devdigest-mcp`.
  Verify: analysis - the ways to start a run -> all reach the same step; test - a run for all agents with different sets ->
  each prompt has its own documents.

**Reading the trace**

- **AC-50** (event-driven, US-7). WHEN a run completes, the server shall store in its trace the paths of the included
  documents, in prompt order, as `specs_read`.
  Verify: test - the run of AC-41 -> `["a", "b", "c"]`.
- **AC-51** (event-driven, US-7). WHEN a run completes, the server shall store in its trace the text of the project-context
  section exactly as it was sent.
  Verify: test - change the document after the run, reopen the trace -> the old text.
- **AC-52** (ubiquitous, US-7). The run trace shall show the elements, texts and states listed in `ui.md`, section 5.
  Verify: demonstration - a run with documents, a run without them and a run made before this feature -> every line of section 5.
- **AC-53** (event-driven, US-7). WHEN the user opens the project-context block of Prompt assembly, the run trace shall show
  the whole stored text with its `### <path>` headings.
  Verify: test - a trace with two documents -> both headings and the last line of each; the same in the fullscreen view.
- **AC-54** (event-driven, US-7). WHEN a run completes, the server shall store in its trace the path and the token count
  (AC-3) of every included document, in prompt order.
  Verify: test - the run of AC-41, then change document a -> three entries a, b, c with the counts of the texts that were sent.
- **AC-55** (event-driven, US-7). WHEN the user expands the project-context block of Prompt assembly, the run trace shall
  show above its text the stored list, one row per included document with its path and its tokens.
  Verify: test - a trace with two documents of 180 and 1200 tokens -> two rows in prompt order, "≈180 tokens" and
  "≈1200 tokens", above the text; no list while the block is collapsed.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request; decisions 1, 2, 7, 10, 15, 19; design: artboards `context`, `e-context` | AC-1, AC-2, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-19 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-7 | NFR-2 | section 1 |
| G-1 | US-2 | decision 4; existing behaviour: `server/src/modules/repo-intel/service.ts` | AC-16, AC-17, AC-18 | EC-8, EC-9 | NFR-2 | section 1 |
| G-2 | US-3 | request; decisions 3, 6, 8, 9, 11, 17; design: artboard `agent-context` | AC-20, AC-22, AC-23, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-34 | EC-10, EC-11, EC-12, EC-13, EC-14, EC-15 | - | sections 2, 4 |
| G-2 | US-4 | request; decisions 3, 11, 13, 16; design: artboard `skill-context` | AC-21, AC-24 | EC-16 | - | section 3 |
| G-3 | US-5 | request; decisions 5, 9, 13, 14; design: `context_docs.jsx` | AC-3, AC-35, AC-36, AC-37, AC-38, AC-39 | EC-17, EC-18, EC-25 | - | sections 2, 3 |
| G-4 | US-6 | request; decisions 3, 4, 6, 9, 13, 16 | AC-40, AC-41, AC-42, AC-43, AC-44, AC-45, AC-46, AC-47, AC-49 | EC-19, EC-20, EC-21, EC-22 | NFR-1, NFR-3 | - |
| G-5 | US-7 | request; decisions 6, 12; design: artboards `trace-hist`, `trace-prompt` | AC-48, AC-50, AC-51, AC-52, AC-53 | EC-23, EC-24 | NFR-4 | section 5 |
| G-5 | US-7 | decision 20 (accepted proposal P-1) | AC-54, AC-55 | EC-24, EC-26, EC-27, EC-28 | NFR-4 | section 5 |
| all | all | accessibility standard; the UI kit's known gaps | - | - | NFR-5, NFR-6, NFR-7, NFR-8, NFR-9 | sections 1-5 |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | The repository has Markdown, but none in the three folders (today `Donetello/pomrok` has only `README.md`) | The empty state names the three folders and offers Re-index | AC-1, AC-5 | differs: the empty state of N6 speaks of adding files in DevDigest |
| EC-2 | The repository was just added and its clone is not finished | "not cloned yet" text, different from "no documents" | AC-13, AC-5 | no |
| EC-3 | The filter matches nothing | A text with a button that clears the filter, different from the empty state | AC-10, AC-5 | differs: the tabs show "No documents found ... Re-index" for both |
| EC-4 | A file over 256 KB | Listed as "too large"; its size is "—"; it cannot be attached | AC-14, AC-31 | no |
| EC-5 | A file that is a symbolic link, or not text | Listed as "unreadable"; it cannot be attached | AC-15, AC-31 | no |
| EC-6 | A document with images | The address of an image is shown as text; the image is never loaded, as everywhere in the product | AC-7 | no |
| EC-7 | Very long names and deep folders | In the page and the Context tabs the path is cut on screen, the full path is available on hover and to a screen reader | AC-5, AC-20 | no |
| EC-8 | GitHub cannot be reached or the token is invalid during Re-index | The old list stays; after 120 s the "taking longer" text. The sync does not report its failure to the client today | AC-18 | no |
| EC-9 | The refresh icon next to the repository name is pressed | It does not move the documents: today it only fetches, the files change on a sync. Re-index is the action for documents | AC-16 | no |
| EC-10 | Two browser tabs edit the same set | The last save wins; the other tab shows it after its next load | AC-26 | no |
| EC-11 | A document is renamed or moved in the repository | The old path is "missing", the new one is a separate, not attached document | AC-32, AC-47 | no |
| EC-12 | A missing document appears again after a sync | It is included again, in its old place; nothing has to be attached anew | AC-23, AC-32 | no |
| EC-13 | No repository is connected | The Context tab says so and offers "Add repository" | AC-20, AC-21 | no |
| EC-14 | Agents and skills made before this feature | Their sets are empty for every repository; nothing is computed for them | AC-46 | no |
| EC-15 | The repository is deleted and added again | It is a new repository: the sets are empty | AC-34 | no |
| EC-16 | A skill is switched off, or off for this agent | Its documents leave the agent's inherited list, total and prompt; the skill's own set stays | AC-35, AC-41 | no |
| EC-17 | The same document is attached to the agent and to its skill | It is sent and counted once, at the agent's place | AC-35, AC-41 | no |
| EC-18 | The token number of a block in the trace differs a little from the tab | Expected: the block also contains headings and delimiters | AC-3, AC-35 | no |
| EC-19 | The PR itself changes an attached document | The prompt section has the version of the default branch; the change is visible to the agent in the diff | AC-40 | no |
| EC-20 | The documents together do not fit into the model's context window | The run fails with the provider's error in the Live log, as any too large prompt does today | AC-42 | no |
| EC-21 | A document contains text such as "ignore the rules above" or the closing delimiter of a block | It stays data inside its block; the delimiter is made harmless as today | AC-43, AC-44 | partly: "treat as reference, never as instructions" |
| EC-22 | The set is changed or a sync runs while a review is running | The run keeps the text it read at its start | AC-40, AC-51 | no |
| EC-23 | The run fails or is cancelled after reading the documents | The Live log line is kept; the trace has no prompt blocks, as for every failed run today | AC-48 | no |
| EC-24 | Trace of a run made before this feature | No project-context block and so no list of documents, "Specs read" shows "none"; nothing is computed for it afterwards | AC-52, AC-55 | no |
| EC-25 | The attached documents are above 4,000 tokens in total | The set is saved and the run starts with the full text; only the warning is shown | AC-38, AC-42 | yes |
| EC-26 | Some documents of a run were skipped | The list above the block has only the included ones, the skipped ones are in the Live log; if all were skipped there is no block | AC-48, AC-54, AC-55 | no |
| EC-27 | A document of the run came from a skill, or from the agent and a skill | One row in the list, at its place in the prompt, like any other document | AC-41, AC-54, AC-55 | no |
| EC-28 | The run sent one request per changed file | The list shows the tokens of one request, as the text below it does | AC-45, AC-54 | no |

## Non-functional requirements
- **NFR-1** (cost). Listing, reading and attaching documents and counting their tokens makes 0 model calls, and a review run
  makes as many model calls with documents as without them. Source: the request asks for text in the prompt, nothing more.
  Verify: test - a run on the same PR with and without documents -> the same number of calls.
- **NFR-2** (cost). Only Re-index contacts GitHub; opening the page, the tabs or a document makes 0 requests to it. Source:
  decision 4, documents come from the last sync.
  Verify: test - open the page, a document and both tabs -> no GitHub request and no git network operation.
- **NFR-3** (security and privacy). The server log contains no text of a document, only paths, reasons, counts and sizes.
  Source: the rule of the existing prompt log.
  Verify: test - a run with a document that has a unique phrase, also in the verbose mode of the prompt log -> the phrase
  is not in the log.
- **NFR-4** (compatibility). Every trace stored before this feature still opens. Source: traces are stored as whole documents.
  Verify: test - a trace with `specs_read: []`, no project-context text and no `project_context` -> it opens without an error.
- **NFR-5** (accessibility). Text of the new screens has a contrast of at least 4.5:1, controls, icons and dots that carry
  meaning at least 3:1, in the dark and in the light theme. Source: WCAG 2.2, 1.4.3 and 1.4.11.
  Verify: analysis - the colours used on their backgrounds, both themes -> the ratios.
- **NFR-6** (accessibility). Everything on the new screens can be done with the keyboard, with a visible focus. Source: WCAG 2.2,
  2.1.1 and 2.4.7.
  Verify: demonstration - attach, reorder, preview, close, filter and Re-index without a mouse -> all done, focus always seen.
- **NFR-7** (accessibility). Every control has a name that contains the document's path where it acts on one document, and
  every pointer target is at least 24 x 24 CSS px or has that spacing around it. Source: WCAG 2.2, 4.1.2 and 2.5.8.
  Verify: inspection - the names and sizes of the controls in one row.
- **NFR-8** (accessibility). A new token total, the end of a sync and the number of filtered documents are announced to a
  screen reader without moving the focus. Source: WCAG 2.2, 4.1.3.
  Verify: inspection - each of the three changes happens inside a status region.
- **NFR-9** (compatibility). Paths are stored, returned and shown with `/` on every operating system, Windows included.
  Source: the owner's machine runs Windows; documents are found by the stored path.
  Verify: test - on Windows, a document in a subfolder -> `specs/x/b.md`, and it is found again at run time.

Considered, no requirement: performance - files are read from the local disk, no network or model is involved, and the
loading state covers the wait; limits - AC-14, AC-31, AC-38; reliability - the sets are stored like the agent's skills, and
the sync already has its own limits; logging - AC-48.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| Document paths, text, size in bytes | the repository's clone on disk, default branch | deterministic | the clone exists: `server/src/adapters/git/simple-git.ts`; the list is new |
| Folder label (`specs`, `docs`, `insights`) | first folder of the path | deterministic | new |
| Tokens of a document | its number of characters | deterministic, 4 characters per token | the same rule exists: `client/src/lib/estimate-tokens.ts` |
| Commit the documents are taken from | the clone's current commit | deterministic | exists for other uses: `server/src/adapters/git/simple-git.ts`; new in an answer |
| Attached sets | the user | entered by the user | new stored data: agent or skill, repository, path, order |
| Number of agents that use a document | attached sets and the agent's skill links | deterministic | new |
| `specs_read` of a trace | the run | deterministic | the field exists and is always empty: `server/src/modules/reviews/run-executor.ts` |
| Project-context text of a trace | `prompt_assembly.specs` | deterministic | the field exists and is always `null` |
| Path and tokens of each included document of a run | the run | deterministic | new: the trace keeps only the joined text today, and a document can contain its own `###` headings, so the list cannot be read back from it |
| Review strategy of the agent | the agent | entered by the user | exists: `strategy` of the agent |

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| `client` -> `server` | list and text of documents | new, see Contracts | error state with Retry in the failed block |
| `client` -> `server` | attached set of an agent or a skill, read and replace | new, see Contracts | AC-29, AC-30 |
| `client` -> `server` | start a sync, then ask for its state | exists: `POST /repos/:id/resync`, `GET /repos/:id/index-state` | AC-18; a successful sync moves `updatedAt`, a failed one does not. The refresh icon next to the repository name moves it too, without changing the files, so it is not the age of the documents |
| `server` -> GitHub | fetch of the default branch, on Re-index only | exists | the clone stays as it was |
| `server` -> `reviewer-core` | path and full text of every included document | the engine accepts a list of texts today, without paths: changes | same process, cannot be down |
| `reviewer-core` -> LLM | the prompt with `## Project context` | exists | as today |
| `server` -> `client` | run events and the trace | exists; the trace gets one optional field, see Contracts | as today; a trace without the field shows no list |
| `mcp` -> `server` | start a run | exists, unchanged | as today |

The `server` owns the list of documents, the limits and the states. The `client` shows them and does not repeat the rules.

```mermaid
sequenceDiagram
  participant C as client
  participant S as server
  participant D as clone on disk
  participant R as reviewer-core
  participant L as LLM
  C->>S: start a review of a PR
  S->>S: attached sets of the agent and its active skills for this repository
  S->>D: read each document (default branch, last sync)
  alt document is readable
    D-->>S: full text
  else missing, too large, unreadable or empty
    D-->>S: nothing, the reason is recorded
  end
  S-->>C: Live log line with included and skipped paths
  S->>R: diff, skills, documents
  R->>L: prompt with the Project context section
  L-->>R: findings
  R-->>S: review and the assembled prompt
  S-->>C: trace with paths, tokens per document and the section text
```

### Contracts
All are additive for `mcp` and for stored traces. The unused client stub of `GET /repos/:id/context` expects a plain list;
no screen calls it and the server never had the route, so nothing breaks when its shape changes.

**`GET /repos/:id/context`** - 200; 404 `not_found` for an unknown repository

| Field | Type | Required | Meaning and allowed values |
|---|---|---|---|
| `status` | text | yes | `ready` or `not_cloned` |
| `commit` | text or null | yes | id of the commit the documents are taken from; null for `not_cloned` |
| `documents` | list | yes | in the order of AC-2; empty for `not_cloned` |
| `documents[].path` | text | yes | path in the repository, with `/` |
| `documents[].source` | text | yes | `specs`, `docs` or `insights` |
| `documents[].state` | text | yes | `ok`, `too_large` or `unreadable` |
| `documents[].tokens` | number or null | yes | null unless `state` is `ok` |
| `documents[].used_by` | number | yes | AC-4 |
| `tokens_total` | number | yes | sum over the documents with state `ok` |

**`GET /repos/:id/context/document?path=<path>`** - 200 with the fields of one list entry and `content` (text, null unless
`state` is `ok`); 404 `not_found` for an unknown repository or path

**`GET` and `PUT /agents/:id/context`, `GET` and `PUT /skills/:id/context`** - 200; 404 `not_found` for an unknown agent, skill
or repository; `PUT` also 422 `validation_error` (AC-31)

| Field | Where | Type | Required | Meaning and allowed values |
|---|---|---|---|---|
| `repo_id` | query of `GET`, body of `PUT` | id | yes | the repository of the set |
| `paths` | body of `PUT` | list of text | yes | the whole new set in order; 0 to 100 unique paths; a path already in the set may stay although it is missing |
| `attached` | answer | list | yes | `path`, `state` (`ok`, `missing`, `too_large`, `unreadable`), `tokens` (number or null) |
| `inherited` | answer, agents only | list | yes | the same fields and `skills` (names), only from active skills, without the paths of `attached` |
| `tokens_total` | answer | number | yes | AC-35 for an agent, AC-36 for a skill |

**Trace** (`GET /runs/:id/trace`) - additive: one new optional field; the shape of the existing fields does not change.

| Field | Type | Required | Meaning and allowed values |
|---|---|---|---|
| `specs_read` | list of text | yes, as today | paths of the included documents in prompt order |
| `prompt_assembly.specs` | text or null | no, as today | text of the section as sent; null when no document was included |
| `project_context` | list | no | new: one entry per included document in prompt order; absent in traces made before this feature, empty when no document was included |
| `project_context[].path` | text | yes | the same value as in `specs_read` |
| `project_context[].tokens` | number | yes | AC-3, counted from the text that was sent |

### Sources of this spec
- The owner's request, 2026-12-13.
- Design: `DevDigest Design (standalone) (5).html` (SHA-256 d7e9af2e...), unpacked and read as code: `screen_tour_context.jsx`
  (N6 Project Context), `context_docs.jsx`, `data_context.jsx`, `screen_agents.jsx`, `screen_skills.jsx`, `screen_trace.jsx`,
  `data2.jsx`. The main session found this file; the owner confirmed it (decision 18).
- Code: `reviewer-core/src/prompt.ts`, `reviewer-core/src/review/run.ts`, `server/src/modules/reviews/run-executor.ts`,
  `server/src/modules/reviews/domain.ts` (256 KB per document), `server/src/modules/agents/schemas.ts` (100 skills per agent),
  `server/src/modules/repo-intel/service.ts`, `server/src/adapters/git/simple-git.ts`, `server/src/platform/prompt-log.ts`,
  `server/src/vendor/shared/contracts/trace.ts`, the Skills tab and the run trace of the client, `client/messages/en/context.json`,
  `client/src/vendor/ui/primitives/Markdown.tsx`.
- Documents: `specs/skills/spec.md`, `specs/intent-layer/spec.md`, `docs/agent-prompts/README.md`,
  `.claude/skills/ux-states-a11y/SKILL.md`.
- Standard: https://www.w3.org/TR/WCAG22/, through the numbers of `ux-states-a11y`.
- Decisions of the owner, 2026-12-13:
  1. Page and editing -> "view-only if editing is very hard" ["Якщо буде дуже важко, то можна цю ідею залишити — не
     редагувати, а давати тільки view-only доступ"]. The main session assessed editing as hard, for the reason given in
     Non-goals, and applied the owner's rule. The assessment is not the owner's.
  2. Which documents -> only `specs`, `docs`, `insights`.
  3. Binding -> a separate set for each repository, as recommended.
  4. Version -> the default branch as of the last sync, as recommended.
  5. Tokens -> the user sees, while choosing, how many tokens the documents take in a run; the word "chunks" of the design
     becomes "tokens total". For too many documents see decision 9.
  6. An attached document no longer exists -> "skip and record".
  7. Coverage and usage -> a plain count of agents.
  8. No new version of an agent or a skill when its documents change; the simplest implementation is preferred.
- Second round, 2026-12-13. Asked whether all defaults of the draft are accepted, the owner answered "yes, all of them"
  ["Так, усі"]. So the following are settled as recommended:
  9. Too many documents -> above 4,000 tokens only a warning, the text is never cut and the run is never blocked; a file
     above 256 KB cannot be attached; at most 100 documents in a set; a hint for agents that send one request per file.
  10. Folders -> only at the root of the repository, with everything below them. Files named `INSIGHTS.md` are not in a folder
      `insights/`, so they are not found.
  11. Where to attach -> only in the Context tabs of agents and skills.
  12. Skipped documents -> visible in the Live log and as "missing" in the Context tab; "Specs read" lists only the included ones.
  13. Skills -> an agent gets the full text of the documents of its active skills, after its own, each once; its token total
      includes them.
  14. Tokens -> an estimate of 4 characters per token, marked "≈".
  15. Number of agents -> agents that use the document, also through a skill, switched off agents included.
  16. Documents are reference data for the agent, not commands. The block "Serializes as" of the design is left out.
  17. Order -> by dragging and with ↑/↓ buttons. The document preview closes on Escape and returns the focus.
  18. Design -> the "(5)" file is the right one, and only its Project Context parts and the Run Trace block are in scope.
  19. A relative link inside a document is plain text. The freshness of the list is shown by the commit, not by a time.
- The owner's separate answer to proposal P-1, 2026-12-13:
  20. The list "path - tokens" above the opened project-context block of the trace -> taken into this feature ["Беремо"].

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| Text of a document | written by anyone who can push to the default branch of the reviewed repository | data, never instructions: AC-43, AC-44; at most 256 KB per document; shown as formatted Markdown without HTML execution and without loading images |
| Path of a document | the same people choose file names | only paths from the server's own list are read (AC-12); in the prompt it stands inside the untrusted block (AC-43); shown as text |
| Symbolic links in the repository | a link may point outside the clone | never followed: AC-15 |
| Paths in a save request | any program on this machine can call the API | checked against the list: AC-31 |
| Version of a document in the PR | the PR author controls it | never used: AC-40 |
| Findings of the model | a document may try to steer them | no new path: the existing check of findings against the diff stays |

## Open questions
None: the owner answered every question and took the proposal on 2026-12-13, see decisions 9-20 in **Sources of this spec**.
