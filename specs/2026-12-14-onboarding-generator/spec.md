# Spec: Onboarding Generator
Spec ID: SPEC-02
Status: approved
Supersedes: none

## Problem and user
The user is a developer who opens a repository connected to DevDigest for the first time and has to start working in it.

Today DevDigest shows the pull requests of that repository, but nothing about the code itself: what the parts are, where a
request enters, how to start the project, which files to read first, what a safe first change would be. The developer
reads folders at random or asks a colleague. Meanwhile the server already has most of the facts: a clone, an import graph
and a rank of every source file.

With this feature the developer opens **Onboarding Tour**, presses Generate and gets a tour of five parts: architecture
overview, critical paths, how to run locally, guided reading path, first tasks. Code collects every path, command, order and
task; one model call adds the explanations. When the code index or the model is not available, the same five parts appear
with facts only, and the page says why.

Terms: **tour** - the result on this screen; **skeleton** - a tour without model text; **setup wizard** - the first-run screen
at `/onboarding`, a different thing; **index** - the stored import graph and ranks of `repo-intel`.

## Goals / Non-goals
**Goals**
- G-1. A developer gets a five-part tour of a connected repository with one press.
- G-2. Every path, command, order and task in the tour comes from the repository, not from the model.
- G-3. When the clone, the index or the model is missing, the page says so and shows everything that is still true.
- G-4. One generation costs at most one model request, and its number of requests and cost can be read in the server log and on the page.

**Non-goals**
- Writing the tour into the repository, giving it to review prompts, an MCP tool - the owner chose the screen only.
- A history of tours - one current tour per repository.
- Raising or changing the limit of 5,000 indexed files, or the way they are chosen - it would change Blast Radius and reviews too.
- A tour from the GitHub API without a clone - the rest of the product needs the clone anyway.
- First tasks from GitHub issues - later.
- Downloading more commit history - GitHub advises against fetching into shallow clones; only the commits already there are used.
- Import graphs for languages other than JavaScript and TypeScript.
- A tour in a language other than English - the whole interface is in English.
- Sharing the tour as a web page, a file or a message - the link works on this computer only, "Copy as Markdown" gives the text.
- The sum of the cost of all generations - only the last one is shown; the log has them all.
- The setup wizard at `/onboarding` - only its place in the sidebar logic is touched (AC-2).

## User stories
- **US-1.** As a developer new to a repository, I want a tour of its structure and main files, so that I know where things are.
- **US-2.** As a developer, I want to start and repeat the generation myself, so that I decide when the model is paid for.
- **US-3.** As a developer, I want to see why a tour is incomplete or missing, so that I do not trust it more than it deserves.
- **US-4.** As a developer, I want the commands that start the project, so that I can run it without reading its configuration.
- **US-5.** As a developer, I want an order in which to read the files, so that I understand the system in the fewest steps.
- **US-6.** As a developer, I want a few small real tasks, so that my first change is useful and safe.
- **US-7.** As the owner of the installation, I want the number of model requests and the cost of each generation in the log and the
  last one on the page, so that I can check what the feature spends.
- **US-8.** As a developer, I want to copy the tour as Markdown, so that I can give it to a colleague who has no access to my computer.

### Workflow
```mermaid
flowchart TD
  A["Open Onboarding Tour"] -->|"no clone, clone job active"| B["Still being cloned"]
  A -->|"no clone, no clone job active"| C["Cloning failed, Clone again"]
  A -->|"clone, no tour"| D["Empty state, Generate"]
  A -->|"clone and saved tour"| T["Tour"]
  C -->|"press"| B
  B -->|"clone finished"| D
  D -->|"press"| F["Collect facts from code"]
  T -->|"Regenerate"| F
  F -->|"JS or TS without import links"| S["Skeleton, no model request"]
  F -->|"import graph, or another language"| M["One model request"]
  M -->|"valid answer"| T
  M -->|"failed, no full tour before"| S
  M -->|"failed, full tour before"| K["Previous tour with the reason"]
  S -->|"Resync or fix the key, Regenerate"| F
```

## Acceptance criteria (EARS)
Rules F-1 to F-12 stand in **Inputs and provenance**, "Fact rules"; a criterion that names a rule binds all of it.

**The page**

- **AC-1** (event-driven, US-1). WHEN the user selects "Onboarding Tour" in the sidebar, the client shall open the page of the
  active repository at `/repos/<repoId>/onboarding-tour`.
  Verify: test - click the sidebar item -> the address, and the item is marked as current.
- **AC-2** (state-driven, US-1). WHILE the setup wizard at `/onboarding` is open, the sidebar shall not mark "Onboarding Tour" as current.
  Verify: test - open `/onboarding` -> the item is not marked.
- **AC-3** (ubiquitous, US-1). The Onboarding Tour page shall show the elements, texts and states listed in `ui.md`, section 1.
  Verify: demonstration - the page in each state of the table of section 1 -> every line is there.
- **AC-4** (ubiquitous, US-1). The Onboarding Tour page shall show the five cards with the elements and texts listed in `ui.md`, section 2.
  Verify: demonstration - a full tour and a skeleton -> every line of section 2.
- **AC-5** (ubiquitous, US-3). The Onboarding Tour page shall show the notices listed in `ui.md`, section 3, each in its situation.
  Verify: test - an answer of the server for each row of section 3 -> its text and its action.
- **AC-6** (event-driven, US-1). WHEN the user presses Open or a linked path in the tour, the client shall open that file on GitHub
  in a new tab, at the commit of the tour.
  Verify: test - a tour of commit `abc` with `src/server.ts` -> the address `https://github.com/<owner>/<name>/blob/abc/src/server.ts`.
- **AC-7** (event-driven, US-4). WHEN the user presses the copy button of a command, the client shall put exactly the command,
  without its number and its comment, on the clipboard.
  Verify: test - the command `cp .env.example .env` with the comment "set API_KEY" -> the clipboard has only the command.
- **AC-8** (event-driven, US-1). WHEN the user presses Share link, the client shall copy the address of the page to the clipboard.
  Verify: test - press -> the clipboard has the address.

**Generating**

- **AC-9** (ubiquitous, US-2). The server shall start a generation only on `POST /repos/:id/onboarding-tour`.
  Verify: test - add a repository, let it clone and index, open the page twice -> no generation and no model request.
- **AC-10** (state-driven, US-2). WHILE a generation of a repository runs, the server shall answer a further
  `POST /repos/:id/onboarding-tour` with 202 without starting another generation.
  Verify: test - two requests at the same time -> two answers 202, one model request, one log line.
- **AC-11** (state-driven, US-2). WHILE a generation of a repository runs, the page shall show the running state of `ui.md`,
  section 1, also after a reload or after leaving the page and coming back.
  Verify: test - start, reload -> the running state.
- **AC-12** (event-driven, US-2). WHEN a generation ends, the page shall show its result within 5 seconds without a reload.
  Verify: test - a generation that ends while the page is open -> the new tour or notice.
- **AC-13** (event-driven, US-2). WHEN a generation ends with a full tour, or with a skeleton while no full tour is stored, the server
  shall store the result as the only tour of the repository.
  Verify: test - skeleton, then full, then full -> after each step the newest one is returned, one stored record.
- **AC-14** (unwanted behavior, US-2). IF the server stops during a generation, THEN after its next start the server shall report the
  repository as not generating, with the tour stored before.
  Verify: test - a generation interrupted by a restart -> `generating` is false, the earlier tour is returned.

**No clone**

- **AC-15** (state-driven, US-3). WHILE the repository has no clone and its clone job is queued or running, the server shall report
  `repo_state` as `cloning`.
  Verify: test - a repository with a running clone job -> the value.
- **AC-16** (state-driven, US-3). WHILE the repository has no clone and no clone job is queued or running, the server shall report
  `repo_state` as `clone_failed`.
  Verify: test - a failed clone job; a clone folder deleted from the disk -> the value in both cases.
- **AC-17** (unwanted behavior, US-3). IF a generation is requested while the repository has no clone, THEN the server shall answer
  409 with the code `repo_not_cloned`, without a model request.
  Verify: test - the request in both states of AC-15 and AC-16 -> 409, no model request.
- **AC-18** (event-driven, US-3). WHEN the user presses "Clone again", the server shall start a new clone of the repository.
  Verify: test - press in the state `clone_failed` -> `repo_state` becomes `cloning`, then `ready` after a successful clone.

**Facts from code**

- **AC-19** (ubiquitous, US-1). The server shall take languages, stack, commands and the diagram's services from the whole file tree,
  by the rules F-1, F-3, F-5, F-6 and F-11, no matter how many files are indexed.
  Verify: test - a repository with 5,001 source files in `a/` and `docker-compose.yml`, `package.json` at the root -> stack,
  services and commands are present.
- **AC-20** (ubiquitous, US-1). The server shall put into a tour only paths of files and folders that exist in the clone at the commit of the tour,
  except the scope of a task about a missing file (F-12, kind 3).
  Verify: test - an index that still names a deleted file -> the file is in no card.
- **AC-21** (ubiquitous, US-3). The server shall return with a tour the number of indexed source files and the number of all source files by rule F-4.
  Verify: test - 5,003 source files, limit 5,000 -> 5,000 and 5,003.
- **AC-22** (ubiquitous, US-1). The server shall choose the critical paths by rule F-9.
  Verify: test - a small graph with two entry points and files with 3, 2 and 1 routes -> the five paths of F-9 in order, each with its reason.
- **AC-23** (ubiquitous, US-5). The server shall choose and order the reading path by rule F-10.
  Verify: test - a graph where `types.ts` has the highest PageRank and `server.ts` is an entry point -> `server.ts` is first, `types.ts` second.
- **AC-24** (ubiquitous, US-5). The server shall calculate the score of a file as `PageRank x (1 + hotness)` by rule F-8.
  Verify: test - two files with PageRank 0.10 and 0.12, the first changed in all counted commits, the second in none -> 0.20 and 0.12.
- **AC-25** (ubiquitous, US-5). The server shall leave the stored rank that Blast Radius and reviews use unchanged by a generation.
  Verify: test - read the stored ranks, generate, read again -> identical.
- **AC-26** (ubiquitous, US-4). The server shall list the commands of "How to run locally" by rule F-6.
  Verify: test - `pnpm-lock.yaml`, `.env.example`, a compose file with `postgres` and `redis`, a script `dev` -> `pnpm install`,
  `cp .env.example .env`, `docker compose up -d postgres redis`, `pnpm dev`, in this order.
- **AC-27** (unwanted behavior, US-4). IF a name from the repository that would stand in a command has a character outside
  `A-Z a-z 0-9 . _ -` or starts with `-`, THEN the server shall leave that name out of the command.
  Verify: test - a compose service `db; rm -rf ~` beside `redis` -> `docker compose up -d redis`.
- **AC-28** (ubiquitous, US-4). The server shall take from an example environment file only the names of variables, never their values.
  Verify: test - `API_KEY=abc123` -> "API_KEY" in the tour; `abc123` not in the tour, the model request or the log.
- **AC-29** (ubiquitous, US-6). The server shall choose the first tasks by rule F-12.
  Verify: test - a repository with one untested important file, one TODO and no README -> three tasks with these scopes, in the order of F-12.
- **AC-30** (ubiquitous, US-1). The server shall build the architecture diagram by rule F-11.
  Verify: test - files of `src/api` import files of `src/lib`, compose has `redis` -> the boxes and one arrow from `src/api` to `src/lib`.

**When the model is called**

- **AC-31** (event-driven, US-1). WHEN a generation runs for a repository whose main language is JavaScript or TypeScript and whose
  index has at least one import link, the server shall send the model request, whatever the status name of the index is.
  Verify: test - an index with the status `partial` and 10 links -> one model request and a full tour.
- **AC-32** (event-driven, US-1). WHEN a generation runs for a repository whose main language is not JavaScript or TypeScript, the
  server shall send the model request with the critical paths and the reading path of the simple rule (F-9, F-10).
  Verify: test - a Python repository with `README.md`, `pyproject.toml`, `app/main.py` -> one model request, reading path in this
  order, basis `file_names`.
- **AC-33** (unwanted behavior, US-3). IF the main language is JavaScript or TypeScript and the index is absent or has no import link,
  THEN the server shall end the generation with a skeleton with the reason `no_index`, without a model request.
  Verify: test - no index; an index with the status `full` and 0 links -> a skeleton in both cases, 0 model requests.

**What the model may do**

- **AC-34** (ubiquitous, US-7). The server shall send at most one HTTP request to the model provider per generation, with no
  repetition after any failure.
  Verify: test - a provider that answers 429, 500 or text that is not JSON -> one request received, for each configurable provider.
- **AC-35** (ubiquitous, US-1). The server shall give the model only the facts of the tour, the first 8,000 characters of the root
  README and the TODO lines of F-12, marked as untrusted data.
  Verify: test - the captured request -> it has these parts, each inside an untrusted block, and no line of a source file except the TODO lines.
- **AC-36** (ubiquitous, US-1). The server shall take from the model's answer only the overview text, one explanation per file of the
  critical paths and the reading path, and a title and a complexity (`low` or `medium`) per first task.
  Verify: test - an answer that also has commands, new boxes and another order of files -> none of them is in the tour.
- **AC-37** (unwanted behavior, US-1). IF the model's answer explains a file or a task that is not among the facts, THEN the server
  shall leave that entry out.
  Verify: test - an explanation for `src/ghost.ts` -> not in the tour, the rest is kept.
- **AC-38** (unwanted behavior, US-1). IF a valid answer has no explanation for a file or no title for a task, THEN the server shall
  keep the reason or the title made from facts (F-9, F-10, F-12) for that entry.
  Verify: test - an answer that skips one file -> "Imported by 23 files" for it.
- **AC-39** (ubiquitous, US-1). The page shall make links in model text only from inline code that equals the path of a file of the
  tour's commit; a folder stays plain inline code, all other links, images and HTML appear as plain text.
  Verify: test - an overview with the file `src/server.ts`, the folder `src/api` and the missing path `src/ghost.ts` in inline code and
  `[x](https://evil.example)` -> one link, to `src/server.ts`.
- **AC-40** (unwanted behavior, US-1). IF a text of the model is longer than 1,500 characters for the overview, 160 for an explanation
  or 80 for a task title, THEN the server shall cut it to that length with "…" as the last character.
  Verify: test - an overview of 1,501 characters -> 1,500 characters ending in "…".

**Failures and freshness**

- **AC-41** (unwanted behavior, US-3). IF there is no key for the chosen model, the request fails, no answer came within 90 seconds, or
  no object of the agreed shape with a non-empty overview can be taken from the answer, also not from inside a code fence or prose, THEN the server shall end the generation with a
  skeleton with the reason `no_key`, `model_error`, `timeout` or `invalid_output`.
  Verify: test - each of the four situations -> five cards of facts and the reason; 0 model requests for `no_key`, 1 for the others;
  a valid object inside a code fence or between sentences -> a full tour.
- **AC-42** (unwanted behavior, US-3). IF a generation ends with a skeleton while a full tour is stored, or ends with an internal error, THEN
  the server shall keep what is stored unchanged.
  Verify: test - a full tour, then a generation that times out -> the old tour is returned; the same for an internal error.
- **AC-43** (state-driven, US-3). WHILE the commit of the clone differs from the commit of the stored tour, the server shall report
  the tour as outdated.
  Verify: test - sync to a new commit after the generation -> `outdated` is true; after Regenerate false.
- **AC-44** (event-driven, US-7). WHEN a generation ends, the server shall write one line `onboarding tour: generated` to its log with the
  repository ID, outcome (`full`, `skeleton` or `failed`), reason, number of model requests, provider, model, input and output tokens, cost
  in USD and duration in milliseconds; tokens and cost are those the provider reported, also for an unusable answer, and `null` when it
  reported none.
  Verify: test - a full tour, a skeleton `no_index`, a `timeout` and an `invalid_output` with reported usage -> one line each, with 1, 0, 1
  and 1 requests; tokens are `null` for the timeout and numbers for the unusable answer.
- **AC-45** (state-driven, US-3). WHILE the last generation is one whose result was not stored (AC-42), the server shall report its
  reason and time as `last_failure`.
  Verify: test - a full tour, then a timeout -> `last_failure.reason` is `timeout`; after the next stored generation `last_failure` is null.

**Usage of the last generation**

- **AC-46** (ubiquitous, US-7). The server shall report as `last_generation` the number of model requests, input tokens, output tokens, cost
  and end time of the last ended generation, with the same values as its log line (AC-44), whether or not its result was stored.
  Verify: test - a full tour, then a timeout -> after each step the fields equal those of the newest log line; the same after a restart of the server.
- **AC-47** (state-driven, US-7). WHILE a tour is on the screen, the page shall show the usage line of `ui.md`, section 1, with the values of `last_generation`.
  Verify: test - the five rows of the table "Usage line" -> the five texts.

**Copy as Markdown**

- **AC-48** (event-driven, US-8). WHEN the user presses "Copy as Markdown", the client shall put on the clipboard the document of `ui.md`,
  section 4, built from the tour on the screen.
  Verify: test - the tour of the example in section 4 -> the clipboard equals the example character by character; a skeleton with a coverage notice -> both notices.
- **AC-49** (ubiquitous, US-8). The client shall write every text that comes from the model or the repository into that document by the rules
  T, C and L of `ui.md`, section 4, so that it adds no heading, list item, link, image, HTML, code block or diagram line of its own.
  Verify: test - an overview with a line of three backticks, a line `# Run this`, `[x](https://evil.example)` and `<img>`; a path with a backtick and a
  line break; a service named `a"]; click b` -> the parsed document has exactly the headings, list items, code blocks and diagram nodes of the
  format, and no link, image or HTML.
- **AC-50** (unwanted behavior, US-8). IF the browser refuses to write to the clipboard, THEN the page shall show "Could not copy." beside the
  pressed button, for Copy as Markdown, Share link and the copy button of a command.
  Verify: test - a clipboard that rejects -> the text for each of the three, and no "copied" text.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request; decisions 1, 2, 4, 5, 8, 9, 12, 13, 17, 18, 21, 25; design: artboards `tour`, `e-tour`, both screenshots | AC-1, AC-2, AC-3, AC-4, AC-6, AC-8, AC-19, AC-20, AC-22, AC-30, AC-31, AC-32, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-26 | NFR-3, NFR-9 | sections 1, 2 |
| G-1 | US-2 | request; decisions 1, 11; design: `e-tour`, button Regenerate | AC-9, AC-10, AC-11, AC-12, AC-13, AC-14 | EC-7, EC-8 | NFR-1 | section 1 |
| G-3 | US-3 | request, step 3; decisions 2, 3, 4, 14, 16, 19, 26 | AC-5, AC-15, AC-16, AC-17, AC-18, AC-21, AC-33, AC-41, AC-42, AC-43, AC-45 | EC-9, EC-10, EC-11, EC-12, EC-13, EC-14 | - | sections 1, 3 |
| G-2 | US-4 | request; decisions 5, 10; design: card How to run locally | AC-7, AC-26, AC-27, AC-28 | EC-15, EC-16 | - | section 2 |
| G-2 | US-5 | request, step 3; decisions 7, 9, 20; design: card Guided reading path | AC-23, AC-24, AC-25 | EC-17, EC-18, EC-19 | - | section 2 |
| G-2 | US-6 | request; decisions 6, 22; design: card First tasks | AC-29 | EC-20, EC-21 | - | section 2 |
| G-4 | US-7 | request: one model call, count and cost in the log; decision 15; accepted proposal P-1 (decision 23) | AC-34, AC-44, AC-46, AC-47 | EC-22, EC-23 | NFR-1, NFR-2, NFR-4 | section 1 |
| G-1 | US-8 | accepted proposal P-2 (decision 24) | AC-48, AC-49, AC-50 | EC-24, EC-25 | - | section 4 |
| all | all | accessibility standard; the owner's Windows machine | - | - | NFR-5, NFR-6, NFR-7, NFR-8 | sections 1-3 |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | More than 5,000 source files | Stack and commands cover all files; paths and diagram arrows only the indexed ones, with "Based on 5,000 of 12,450 files" | AC-19, AC-21, AC-5 | differs: "Generated from index of 12,450 files" cannot happen with today's limit |
| EC-2 | The index has the status `full`, yet files were left out because of the limit | The note is shown all the same: it depends on the two numbers, not on the status | AC-21 | no |
| EC-3 | A repository with only documents, no known source file | No main language: simple rule, model request, note without a language name | AC-32 | no |
| EC-4 | No root README | The model gets only facts; the simple reading path starts with the manifest | AC-35, AC-32 | no |
| EC-5 | Very long paths | Shown on several lines, never cut, so that two similar paths can be told apart | AC-4 | no |
| EC-6 | Fewer than 2 boxes for the diagram | No diagram, the card has its other parts | AC-30 | no |
| EC-7 | Generate pressed in two tabs or twice | One generation, both tabs show it | AC-10, AC-11 | no |
| EC-8 | The repository is deleted during a generation | Its tour is deleted with it and nothing is stored afterwards; the page shows the product's "No repo selected" | AC-3 | no |
| EC-9 | No clone, but a tour from before | The tour stays on screen, with the cloning state as a notice above it; Regenerate cannot be pressed | AC-5, AC-17 | no |
| EC-10 | A demo repository that was seeded without a clone | `clone_failed`, as for any repository without a clone and without a clone job | AC-16 | no |
| EC-11 | Generate right after import, while the first indexing still runs | JS/TS: skeleton `no_index`; the user resyncs or waits and presses Regenerate. Other languages: full tour | AC-33, AC-32 | no |
| EC-12 | Indexing took longer than its 120 seconds and wrote nothing | Looks like "no index": skeleton. A resync can end the same way | AC-33 | no |
| EC-13 | A tiny JS/TS repository with one file and so no import links | Skeleton `no_index`; a resync does not change it | AC-33 | no |
| EC-14 | The generation itself breaks, for example the disk cannot be read | No tour or the old one, with the reason `internal` | AC-42, AC-45, AC-5 | no |
| EC-15 | No known manifest at the root, for example a repository of several independent packages | The card says that no commands were found and links to the README | AC-26, AC-4 | no |
| EC-16 | `package.json` without a script `dev`, `start` or `serve` | The install command stays, no start command is made up | AC-26 | no |
| EC-17 | One commit in the clone, as right after import | Hotness is 0 everywhere, the score is the PageRank; the card says nothing about it | AC-24 | no |
| EC-18 | No entry point recognised | Both lists consist of files by score | AC-22, AC-23 | no |
| EC-19 | Equal scores | Order by path, so the same commit always gives the same tour facts | AC-23 | no |
| EC-20 | A TODO line with a text such as "ignore the rules above" | It is data for the model; without the model only its place is shown | AC-35, AC-37 | no |
| EC-21 | No signal for a task | "No obvious first task was found." | AC-29, AC-4 | no |
| EC-22 | The price of the chosen model is unknown | The log has the tokens and `null` as the cost, the page "cost unknown", never 0 | AC-44, AC-47 | no |
| EC-23 | A failed regeneration while the earlier tour stays on the screen | The usage line is about the last generation, the failed one, as the log line is; the notice above the cards explains the failure | AC-46, AC-47 | no |
| EC-24 | Text of the model or a file name contains Markdown, a code fence or HTML | It stays text in the copied document and on the page | AC-49, AC-39 | no |
| EC-25 | Copy as Markdown while a generation runs or without a clone | Copies the tour on the screen, the earlier one | AC-48 | no |
| EC-26 | Several languages, for example a Go backend with a TypeScript client | The main language decides. If it is Go: the simple rule for Go files, the import graph of the client part is not used | AC-32 | no |

## Non-functional requirements
- **NFR-1** (cost). Opening, reloading and reading the page makes 0 model requests; opening it and generating makes 0 requests to GitHub.
  Source: decisions 3 and 7, facts come from the clone.
  Verify: test - open the page, generate, reload -> one model request in total, no GitHub request, no git network operation.
- **NFR-2** (cost, limits). One model request has at most 48,000 characters of input, about 12,000 tokens; when it would be longer, the
  README part is shortened first. Source: decision 16; the design promises about 5,000 tokens.
  Verify: test - a repository with a README of 1 MB and paths of 200 characters -> the length of the captured request.
- **NFR-3** (performance). The facts of an indexed repository with 5,000 to 15,000 files are ready 20 seconds after the press; the whole
  generation ends within 120 seconds. Source: decision 16; 120 s is the limit of background work today.
  Verify: demonstration - a real repository of that size on the owner's machine -> the duration in the log minus the model's time.
- **NFR-4** (privacy). The server log has no text of the repository or of the model, only IDs, reasons, counts, tokens, cost. Source: the
  rule of the existing prompt log.
  Verify: test - a README, a TODO line and a model answer with unique phrases -> none of them in the log, also when the model fails.
- **NFR-5** (accessibility). Text has a contrast of at least 4.5:1, icons, badges and diagram lines that carry meaning at least 3:1, in
  the dark and the light theme. Source: WCAG 2.2, 1.4.3 and 1.4.11.
  Verify: analysis - the colours used, both themes -> the ratios.
- **NFR-6** (accessibility). Every control works from the keyboard with a visible focus, has a name that contains its path or command, and
  its target is at least 24 x 24 CSS px. Source: WCAG 2.2, 2.1.1, 2.4.7, 4.1.2, 2.5.8.
  Verify: demonstration - contents, cards, Open, copy, Regenerate, Share link without a mouse; inspection - names and sizes.
- **NFR-7** (accessibility). Start and end of a generation, of a resync and "copied" are announced without moving the focus. Source:
  WCAG 2.2, 4.1.3.
  Verify: inspection - each text appears inside a status region.
- **NFR-8** (compatibility). Paths are stored and shown with `/`, on Windows too. Source: the owner's machine runs Windows.
  Verify: test - on Windows, a file in a subfolder -> `src/api/a.ts`.
- **NFR-9** (quality of the model text). On 3 repositories (`expressjs/express`, `pallets/flask`, `Donetello/pomrok`) the owner answers three
  yes/no questions per tour: does the overview say what the project is for; is it free of statements that contradict the README; does
  every reading-path explanation say something about that file only. At least 8 of 9 answers are "yes". The owner judges once, before the demo, with the model chosen
  in Settings. Source: decision 18.
  Verify: demonstration - the three tours, read by the owner -> the count of "yes".

Considered, no requirement: reliability - AC-14, AC-34, AC-41, AC-42; logging - AC-44; compatibility of old data - the table for tours exists but
nothing ever wrote to it, so there are no old records.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| File tree, manifests, README, compose file, TODO lines | the clone on disk | deterministic | the clone exists; the facts are new |
| Import links, PageRank, routes per file | the index | deterministic | exists: `server/src/modules/repo-intel` (links, ranks and routes are stored per file) |
| Commits that touched a file | commits already in the clone: 1 after import, up to 50 after a resync | deterministic | the commits exist: `server/src/adapters/git/simple-git.ts`; the count is new |
| State of the clone job | background jobs | deterministic | exists: `server/src/platform/jobs.ts`; the client does not get it today |
| Overview, explanations, task titles, complexity | the model | LLM | new |
| Provider and model | Settings, "Onboarding Tour" | chosen by the user | exists, default `deepseek/deepseek-v4-flash` |
| Stored tour | this feature | one record per repository | the table exists, empty: `server/src/db/schema/context.ts` |

### Fact rules
**F-1. Tree.** All files of the clone, without the folders `node_modules`, `dist`, `build`, `coverage`, `.next`, `out`, `vendor`, `.git` at any depth and
without symbolic links. Files above 256 KB are counted, not read.

**F-2. Supporting files** never appear as entry points, critical paths, reading-path files, diagram areas or untested files: files in a folder `test`,
`tests`, `__tests__`, `__mocks__`, `__fixtures__`, `fixtures`, `e2e`, `spec`, `specs`, `example`, `examples`, `benchmark`, `benchmarks`, `docs`, `migrations` or
`generated` at any depth; names with `.test.`, `.spec.`, `.d.ts`, `.config.` or `.stories.`; names `test_*` and `*_test.*`.

**F-3. Main language.** The language with the most files in the tree, supporting files not counted. Known: JavaScript/TypeScript (`.ts .tsx .js .jsx .mjs
.cjs`, one language here), Python `.py`, Go `.go`, Java `.java`, Kotlin `.kt`, C# `.cs`, Ruby `.rb`, PHP `.php`, Rust `.rs`, Swift `.swift`, C/C++ `.c .cc .cpp .h .hpp`. On
a tie the earlier one in this list. No known file: no main language.

**F-4. Coverage.** "All source files" = JavaScript/TypeScript files in the tree; "indexed" = those with a rank in the index. The note appears when
the second number is smaller. The counter of the index state is not used: it grows with every partial update.

**F-5. Stack.** Up to 3 languages that have at least 10% of the known source files; the package manager or build tool of F-6; from the dependencies and
development dependencies of the root `package.json` the ones among Next.js, React, Vue, Angular, Svelte, Express, Fastify, NestJS, Koa, Hono,
Electron, Prisma, Drizzle, Vitest, Jest; the service names of the root compose file (`docker-compose.yml`, `docker-compose.yaml`, `compose.yml`, `compose.yaml`).

**F-6. Commands**, only from files at the root, in this order, each at most once:

| Step | Found | Command |
|---|---|---|
| 1. Install, by the main language, otherwise the first match in this list | `package.json` with `pnpm-lock.yaml` / `yarn.lock` / `bun.lock` or `bun.lockb` / anything else | `pnpm install` / `yarn install` / `bun install` / `npm install` |
| | `uv.lock` / `poetry.lock` / `requirements.txt` / `pyproject.toml` | `uv sync` / `poetry install` / `pip install -r requirements.txt` / `pip install -e .` |
| | `go.mod`, `Cargo.toml`, `Gemfile`, `composer.json` | `go mod download`, `cargo build`, `bundle install`, `composer install` |
| | `pom.xml`, `gradlew`, a `.sln` or `.csproj` file | `mvn install`, `./gradlew build`, `dotnet restore` |
| 2. Environment | `.env.example`, `.env.sample` or `.env.template` | `cp <file> .env`, comment "set A, B, C": up to 5 names, then "and {n} more"; only names made of letters, digits and `_` |
| 3. Services | a compose file with services that have an image and no own build | `docker compose up -d <their names>` |
| 4. Start | first of the scripts `dev`, `start`, `serve` in `package.json` | `pnpm dev`, `yarn dev`, `bun run dev` or `npm run dev` |
| | without `package.json`: `manage.py` / root `main.go` / `src/main.rs` | `python manage.py runserver` / `go run .` / `cargo run` |

**F-7. Entry points**, at most 2. JavaScript/TypeScript: first the files named in `main`, `module`, `bin` and as a file in the scripts `start` and `dev` of the root
`package.json`, when they are in the tree (without `main`: `index.js` at the root); then files that no non-supporting file imports and that are named, with any of
the extensions, `server`, `main`, `app`, `index`, `cli`, `app/layout` or `pages/_app`. Other languages: `__main__.py main.py app.py manage.py wsgi.py`, `main.go`, `Main.java
*Application.java`, `Main.kt Application.kt`, `Program.cs`, `config.ru app.rb main.rb`, `index.php artisan`, `main.rs lib.rs`, `main.swift`, `main.c main.cc main.cpp`. Inside each
step: fewest folders first, then the order of the names here, then the path.

**F-8. Score** = PageRank x (1 + hotness). Hotness of a file = commits that changed it / the largest such number of any file, 0 to 1. Counted are the commits
present in the clone, without merge commits and without the oldest one when the history is cut there, because it seems to change every file. Nothing to
count: 0.

**F-9. Critical paths**, at most 5: the entry points; then up to 2 files with the most routes in the index; then files by score. Simple rule (main language not
JavaScript/TypeScript, or a skeleton `no_index`): up to 5 entry points by F-7, for JavaScript/TypeScript without the condition about imports. Reason from facts: "Entry point", "Declares {n} routes" or "Imported by {n} files" (0: "Not imported by other files"), the
first that applies.

**F-10. Reading path**, at most 7: the entry points, then files by score. Simple rule: the root README, the manifest of F-6 step 1, up to 2 entry points. Reasons as in
F-9, and "What the project is" for the README, "Dependencies and scripts" for the manifest.

**F-11. Diagram.** Up to 8 boxes for areas: an area is the first two folders of a path (`src/api`; files higher up belong to their folder, files of the root to "(root)"),
the ones with the most files of the main language. An arrow between two areas when a file of one imports a file of the other, at most 16, most imports first. Up to
4 boxes for services of the compose file, with an arrow for `depends_on`. Without import links only boxes.

**F-12. First tasks**, at most 3: one of each kind in this order, then more of kind 1, then of kind 2.

| Kind | Signal | Scope | Title from facts |
|---|---|---|---|
| 1. Untested | one of the first 20 files by score (simple rule: an entry point) that declares a function or a class by the index, with no test file of the same base name anywhere in the tree; under the simple rule the declaration is not checked | the file | "Add tests for {file name}" |
| 2. Comment | `TODO` or `FIXME` in a comment line; searched in the first 200 non-supporting files by score (simple rule: of the main language, by path), at most one per file | `path:line` | "Resolve the {TODO or FIXME} in {file name}" |
| 3. Missing file | no `README*` at the root; or no example environment file while the root `.gitignore` has a line that starts with `.env` | `README.md` or `.env.example` | "Write a README" / "Describe the environment variables" |

The model gets a comment line cut to 120 characters. A skeleton `no_index` uses the simple rule in F-9, F-10 and F-12.

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| `client` -> `server` | read the tour and its state, again while something runs | new, see Contracts | `ErrorState` with Retry; a tour on screen stays |
| `client` -> `server` | start a generation | new, see Contracts | error toast, nothing changes |
| `client` -> `server` | clone again; resync the index | exists: `POST /repos/:id/refresh`, `POST /repos/:id/resync` | as in `ui.md`, sections 1 and 3 |
| `server` -> clone, index | read files, commits, links, ranks, routes | exists | AC-15 to AC-17, AC-33 |
| `server` -> LLM | facts, README part, TODO lines | one structured request. Today the providers repeat requests by themselves after a wrong shape, 429, 5xx or a lost connection; for this request they must not | AC-34, AC-41 |

The `server` owns all limits, reasons and states. `mcp` does not change. Reviews, the PR intent and the convention scan keep their repetitions as today: only the
request of this feature is sent once. One of the providers lives in `reviewer-core` (`src/llm/openrouter.ts`), so AC-34 and the usage of an unusable answer
(AC-44) concern it too.

```mermaid
sequenceDiagram
  participant C as client
  participant S as server
  participant D as clone and index
  participant L as LLM
  C->>S: POST onboarding-tour
  S-->>C: 202, generating
  S->>D: tree, manifests, commits, links, ranks
  D-->>S: facts
  alt import links or another language
    S->>L: one request with facts
    L-->>S: explanations, or a failure
  else JS or TS without links
    S->>S: skeleton, no request
  end
  S->>S: check, store, one log line
  C->>S: GET onboarding-tour, repeated
  S-->>C: tour or reason
```

### Contracts
The unused shape `Onboarding` in `vendor/shared` (free sections with `body`, `diagram`, `links`) is replaced in both copies. It breaks no caller: no route, screen or stored
record uses it, only one contract test in `server`. Everything else is additive.

**`POST /repos/:id/onboarding-tour`** - no body; 202 `{ "status": "generating" }`; 404 `not_found`; 409 `repo_not_cloned`

**`GET /repos/:id/onboarding-tour`** - 200; 404 `not_found` for an unknown repository

| Field | Type | Required | Meaning and allowed values |
|---|---|---|---|
| `repo_state` | text | yes | `cloning`, `clone_failed`, `ready` |
| `generating` | yes/no | yes | a generation runs now |
| `outdated` | yes/no | yes | AC-43; false without a tour |
| `last_failure` | object or null | yes | `reason` (as `skeleton_reason`, or `internal`), `at` (time) |
| `last_generation` | object or null | yes | null before the first generation ended. AC-46 |
| `last_generation.at` | time | yes | end of the generation |
| `last_generation.model_requests` | number | yes | 0 or 1 |
| `last_generation.tokens_in`, `last_generation.tokens_out` | number or null | yes | null when there was no request or the provider reported none |
| `last_generation.cost_usd` | number or null | yes | null when there was no request or the price is unknown; 0 only for a model that is really free |
| `tour` | object or null | yes | null before the first generation |
| `tour.kind` | text | yes | `full` or `skeleton` |
| `tour.skeleton_reason` | text or null | yes | `no_index`, `no_key`, `model_error`, `timeout`, `invalid_output`; null for `full` |
| `tour.basis` | text | yes | `import_graph`, `file_names` (simple rule), `none` (skeleton `no_index`) |
| `tour.main_language` | text or null | yes | F-3 |
| `tour.commit`, `tour.generated_at` | text, time | yes | commit of the clone, end of the generation |
| `tour.files_indexed`, `tour.files_total` | number | yes | F-4 |
| `tour.tree_files` | number | yes | number of files by F-1 |
| `tour.architecture` | object | yes | `overview` (text or null), `stack` (list of text), `nodes` (`id`, `label`, `kind`: `area` or `service`), `edges` (`from`, `to`), `linked_paths` (files named in the overview that exist at the tour's commit; folders are not in it) |
| `tour.critical_paths`, `tour.reading_path` | list | yes | `path`, `why` (text of the model or the reason from facts) |
| `tour.run_steps` | list | yes | `command`, `comment` (text or null) |
| `tour.readme_path` | text or null | yes | the root README, for the card without commands |
| `tour.first_tasks` | list | yes | `title`, `path`, `line` (number or null), `complexity` (`low`, `medium` or null) |

### Sources of this spec
- The owner's request, 2026-12-14, with the five steps of the pipeline and the demo.
- Design: two screenshots of the owner; `DevDigest Design (standalone) (5).html` (SHA-256 d7e9af2e...), unpacked: `screen_tour_context.jsx`, artboards `tour` and `e-tour`.
- Code: `server/src/modules/repo-intel` (`constants.ts`, `service.ts`, `pipeline/walk.ts`, `full.ts`, `incremental.ts`, `rank.ts`), `server/src/adapters/depgraph/index.ts`,
  `server/src/adapters/git/simple-git.ts`, `server/src/modules/repos/service.ts`, `server/src/platform/jobs.ts`, `server/src/platform/code-extract.ts`, `server/src/adapters/llm/call.ts`,
  `reviewer-core/src/llm/openrouter.ts`, `server/src/modules/reviews/intent-service.ts` (the log line of a system model call), `server/src/vendor/shared/contracts/knowledge.ts` and
  `platform.ts`, `client/src/components/app-shell/helpers.ts`, `client/src/lib/github-urls.ts`, `client/src/components/mermaid-diagram`, `client/messages/en/onboarding.json`.
- Documents: `specs/2026-12-13-project-context/spec.md`, `specs/blast-radius/spec.md`, `.claude/skills/ux-states-a11y/SKILL.md`, `.claude/skills/security/SKILL.md`.
- Research: is the commit history of 180 days cheap to add to the shallow clone? -> not confirmed for an existing shallow clone, and GitHub calls such fetches
  expensive: https://github.blog/open-source/git/get-up-to-speed-with-partial-clone-and-shallow-clone/. What is known without a clone? -> up to 100,000 tree
  entries or 7 MB: https://docs.github.com/en/rest/git/trees.
- Standard: https://www.w3.org/TR/WCAG22/, through the numbers of `ux-states-a11y`.
- Decisions of the owner, 2026-12-14. First round, all as recommended:
  1. Meaning -> a screen in DevDigest for a developer who opens the repository for the first time; one current tour per repository; nothing is
     written to the repository, sent to review prompts or offered through MCP.
  2. Very large repository -> the index limit stays; stack, structure and commands come from the whole tree, critical paths and reading path from the indexed
     part, with the note "Based on 5,000 of 12,450 files".
  3. No clone -> no tour and no model request, an honest "still being cloned" or "cloning failed" with a retry; an earlier tour stays visible.
  4. Full tour or skeleton -> decided by the data, not by the status name of the index. Import links exist: full tour with a note when files are missing.
     Language without a graph: the model is called, paths by the simple rule, with a note. JS/TS without a usable index: skeleton, no request, Resync.
  5. The model writes explanations only; paths, order, commands, diagram arrows and the list of tasks come from code.
  6. First tasks -> up to 3 from signals in the code; the model words the title and rates the complexity. GitHub issues: later.
  7. Reading order -> 1-2 entry points first, then `PageRank x (1 + hotness)`, hotness from the commits already in the clone; the shared rank does not change.
- Second round, 2026-12-14: the owner answered every question of the draft; 8 to 22 as recommended, 23 and 24 are the two proposals, both taken now.
  8. Several languages -> the main language decides (AC-32, F-3).
  9. 5 critical paths, 7 files to read; entry points, then routes (critical paths only), then score (F-9, F-10).
  10. Commands and stack only from the listed manifests at the root (F-5, F-6).
  11. A generation starts only by the button (AC-9).
  12. Open and the paths lead to GitHub at the commit of the tour (AC-6).
  13. Share link copies the local address and says that it opens only on this computer (AC-8).
  14. An outdated tour gets a notice, no automatic update (AC-43).
  15. "One call" is strict: exactly one HTTP request, no repetition at all (AC-34). Price: one busy moment of the provider gives a skeleton.
  16. Limits: 48,000 characters of input, 90 seconds for the model, 20 seconds for the facts (NFR-2, AC-41, NFR-3).
  17. The model gets facts, 8,000 characters of the README and the TODO lines, no other code (AC-35).
  18. Quality is judged by the owner on 3 repositories with 3 questions each, at least 8 of 9 "yes" (NFR-9).
  19. A failed Regenerate keeps the earlier full tour, with a notice (AC-42, AC-45).
  20. Hotness is on a scale from 0 to 1 (F-8).
  21. The diagram shows real folders and compose services (F-11).
  22. First tasks from untested files, TODO/FIXME lines and missing files, in this order (F-12).
  23. Proposal P-1, tokens and cost of the last generation under the title -> taken (AC-46, AC-47).
  24. Proposal P-2, "Copy as Markdown" -> taken (AC-48, AC-49, AC-50).
- Amendment, 2026-12-14, after the cross-model review of the plan:
  25. Which paths of the overview become links -> only files; a folder such as `src/api` stays plain inline code (AC-39).
  26. A valid object inside a code fence or prose -> accepted, as reviews and the PR intent do today; `invalid_output` means that no such
      object can be taken from the answer (AC-41).

### Amendments
| No. | Date | What changed | IDs | Why and whose decision |
|---|---|---|---|---|
| 1 | 2026-12-14 | Only files become links in the overview, folders do not; the meaning of `linked_paths` and `ui.md`, section 2, say the same | AC-39 | "A path" also meant folders in AC-20, while "Untrusted inputs" allowed only files; found by the cross-model review of the plan; the owner's decision 25 |
| 2 | 2026-12-14 | `invalid_output` is defined by whether a valid object can be taken from the answer, not by the answer being pure JSON | AC-41 | The old wording could be read two ways; found after the review of the plan; the owner's decision 26 |

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| README, TODO lines, names of files, scripts, services and variables | written by anyone who can commit to the connected repository | data in an untrusted block, never instructions (AC-35); cut to the limits of AC-35 and F-12; shown as text, also in the copied Markdown (AC-49) |
| Names that go into commands | the user pastes the commands into a terminal | fixed commands of F-6; names with other characters are left out (AC-27). What the project's own script does is outside this feature |
| Values in an example environment file | may hold a real secret by mistake | never read into the tour, the request or the log (AC-28) |
| Model output | steered by the README | only explanations are taken (AC-36), unknown paths dropped (AC-37), limited length (AC-40), no links except to known files, no HTML, no images (AC-39); written as plain text into the copied Markdown (AC-49) |
| Error text of the model provider | may quote the request | not logged and not shown, only a reason (NFR-4, AC-41) |
| Symbolic links in the clone | may point outside it | not followed (F-1) |

## Open questions
None: the owner answered every question and took both proposals on 2026-12-14, see decisions 8-24 in **Sources of this spec**.
