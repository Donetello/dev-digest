# Verification: Onboarding Generator

Plan: [plan.md](plan.md) · spec: [spec.md](spec.md) (SPEC-02) · screen: [ui.md](ui.md) · 2026-12-14, branch `Module-L05`, range `3944b53..0252da0`.

The matrix was made by the `plan-verifier` agent on `2b1a2a0`. The main session ran the full check and the browser demonstrations, closed two
gaps the verifier named, and updated the rows AC-25, AC-31 and NFR-5 on `0252da0`. NFR-3 was closed by the final demonstration on `c303503`.

## Result

| | Count |
|---|---|
| Met | 58 of 59 (all 50 AC, NFR-1 to 8) |
| Not met | 0 |
| Not verifiable here | 1: NFR-9 |

## Open rows

| Row | Why it is open | What closes it |
|---|---|---|
| NFR-9 (8 of 9 answers "yes") | The owner judges the three tours. They are stored: `expressjs/express`, `pallets/flask`, `Donetello/pomrok` | The owner's nine answers |

To look at before NFR-9 is judged:
- `express`: all seven explanations of the reading path only repeat the fact, for example "Imported by 3 files".
- `express`: `lib/response.js` is said to declare 6 routes. They are calls such as `app.get('etag fn')`. The routes come from the existing
  index (F-9), which was not part of this work.

## Final demonstration: `strapi/strapi`

An unfamiliar repository of 7,819 files (6,307 code files of a known language), commit `194c0ec`, 2026-12-14. Started with the button on the page.

- **Calls and cost:** one log line `onboarding tour: generated` with `modelRequests: 1`, 3,219 + 636 tokens, $0.00040419.
- **Time (NFR-3):** `durationMs: 3398` with the model's time included, so the facts took less than 3.4 s. The index itself took 80 s before that.
- **Honest status:** the page says "Based on 5,000 of 6,307 files".
- **Checked against the source:** all nine paths exist, the five "Imported by N files" numbers match `file_edges`, the TODO is on line 728.

Weak points seen, all from the index or the fixed rules, not from the model:
- The diagram has eight areas and no arrows: imports by package name (`@strapi/...`) are not in the import graph (26 edges between packages).
  For the same reason the reading path holds local helpers and not the core of Strapi.
- `content-types/list.ts` and `controllers/list.ts` are said to declare a route. They are calls such as `app.get('content-types')`.
- "How to run locally" holds only `yarn install`: `setup` and `watch` of this repository are not among the commands of F-6.
- With `pnpm dev` the API restarted during the index and stopped it, twice. The index was made with the API started without `--watch`.

## Criteria with `Verify: test` whose test is narrower than the Verify line

| AC | What no single test does |
|---|---|
| AC-1 | No click on the sidebar item; its address and the current mark are asserted. Seen in the browser |
| AC-6 | The address with the commit is asserted in the tests of AC-39 and of the tasks, the new tab in the test of AC-6 |
| AC-11 | No reload of the page in a test; the state after a restart of the server is tested |
| AC-21 | 5,003 and 5,000 files are tested on the function, not on a whole tour |
| AC-41 | An answer inside a code fence is tested at the provider, not up to the stored tour |

## Full check

`node scripts/run-checks.mjs --base 3944b53 --it`: **PASS** on `0252da0`: typecheck, lint and tests of the three packages, shared-sync, onion-layers, server integration tests with Docker. Server 821 passed and 8 known Windows failures, client 578, reviewer-core 97, integration 180.

With `expressjs/express` in `server/clones/` the step `server: lint` fails: `eslint .` also reads the cloned repositories (671 messages, all in
`server/clones/expressjs/`, none in our files). For the run above this one clone was moved out of `server/` and put back afterwards.

## Paid generations

Model `openrouter` / `deepseek/deepseek-v4-flash`; counted by the log line `onboarding tour: generated`.

| Repository | Result | Requests | Tokens in / out | Cost, USD | Time, s |
|---|---|---|---|---|---|
| `Donetello/pomrok` | full | 1 | 2,924 / 508 | 0.00053190 | 3.4 |
| `expressjs/express` | full | 1 | 3,063 / 1,995 | 0.00049371 | 19.1 |
| `pallets/flask` | full, by file names | 1 | 1,030 / 3,573 | 0.00057232 | 34.3 |
| `strapi/strapi` | full, 5,000 of 6,307 files | 1 | 3,219 / 636 | 0.00040419 | 3.4 |
| Total | | 4 | | 0.00200212 | |

## Matrix: AC -> task -> test -> commit

Test files: S = `server/test/onboarding-tour-`, C = `client/src/app/repos/[repoId]/onboarding-tour/`, V = C + `_components/OnboardingTourView/OnboardingTourView.test.tsx`,
K = C + `_components/TourCards/TourCards.test.tsx`, MD = C + `tour-markdown.test.ts`, TX = C + `tour-texts.test.ts`.

| AC | Verify hint | Task(s) | Test: file and exact test name | Commit(s) | Verdict | Evidence / gap |
|---|---|---|---|---|---|---|
| AC-1 | test | 7 | `client/src/components/app-shell/AppShell.test.tsx`: "has Onboarding Tour between Pull Requests and Project Context, leading to the tour (AC-1)" (href `/repos/r1/onboarding-tour`); "marks Onboarding Tour as current on its page, and no other item (AC-1)" | 520e3a2, 2b1a2a0; code 520e3a2 | Met | Test checks the link's `href` and the current mark, not a click (no navigation in the test). Demonstration by the main session: item between Pull Requests and Project Context, opens, marked. `nav.ts` +1 line. |
| AC-2 | test | 7 | `AppShell.test.tsx`: "does not mark Onboarding Tour while the setup wizard at /onboarding is open (AC-2)"; `helpers.test.ts`: "marks the Onboarding Tour page, and not the onboarding wizard (AC-2)" | 2b1a2a0, 520e3a2 | Met | `activeKeyFor("/onboarding") === ""`. |
| AC-3 | demonstration | 10 | V: "the states (AC-3)" (loading, failed, cloned no tour, first generation, internal, cloning, clone failed, running with tour, no clone with tour, unknown repo, failed poll); `OnboardingTourView.repair.test.tsx`: "C3: ... the tour query fails without an active repository: the error and Retry, which recovers" | 520e3a2, 2b1a2a0, 185daa2 | Met | Demonstration by the main session: all states seen with ui.md texts; defect "failed list of repos -> placeholders for ever" fixed in 185daa2 and covered by C3 test (not re-seen in browser). Tests pass. |
| AC-4 | demonstration | 9 | K: "a full tour (AC-4)" (5 cards in order, text+stack+diagram, paths, run, reading, tasks), "empty cards and a skeleton", "section 2, lines the first pass left out" | 520e3a2, 2b1a2a0 | Met | Demonstration by the main session: full tour and skeleton, both themes; diagram size defect fixed in 185daa2 and seen right (viewBox 442x281). |
| AC-5 | test | 8, 10 | TX: "tourNotices (AC-5)" (all rows: failure with/without tour, every reason text, skeleton by reason, outdated, coverage, file_names with/without language, order); V: "the notices and their actions (AC-5)" (no_key link to Settings, Resync index waits/updated/120 s), "the notices, all rows, in the order of section 3" | 520e3a2, 2b1a2a0 | Met | Each row of ui.md section 3 has text and action asserted. Also seen in browser by the main session. |
| AC-6 | test | 9 | K: "links open the file at the commit of the tour (AC-6) > in a new tab, without opener"; URL `${BLOB}/src/server.ts` asserted in K "the overview makes links only of files of the tour (AC-39)" | 520e3a2 | Met | New tab and rel asserted in the AC-6 test; the commit-pinned href is asserted in the AC-39 and tasks (`#L42`) tests, not in the AC-6 test itself. Name-only gap: none in behaviour. |
| AC-7 | test | 9 | K: "copy of a command (AC-7, AC-50) > puts only the command on the clipboard, shows a check mark and says Copied" (`cp .env.example .env`) | 520e3a2 | Met | `writeText` called with the bare command. |
| AC-8 | test | 10 | V: "copy (AC-48, AC-50) > Share link copies the address without the part after #"; "the buttons of the header, in detail > Share link copies the address of the page, whole" | 520e3a2, 2b1a2a0 | Met | Address without `#...` is plan A-22 (spec says "address of the page"; consistent). |
| AC-9 | test | 13 | S`routes.it`: "before a generation: no tour; ... reading makes none; the stored ranks stay (AC-9, NFR-1, AC-25, AC-46)" | f5352d4 (1977078 adds NFR-1 test) | Met | Also by inspection: only `routes.ts` POST calls `start`. |
| AC-10 | test | 12, 13 | S`routes.it`: "two presses at once give two 202 and one model request (AC-10)"; S`service`: "a valid answer needs no request for a second press while running: two starts, one request, one line (AC-10)" | f5352d4 | Met | service test run by me (pass); routes.it read. |
| AC-11 | test | 7, 10 | V: "the first generation runs, seen from the start: no button"; "Regenerate starts a generation (AC-11)"; `src/lib/hooks/onboarding-tour.test.tsx`: "an idle page sees a generation started elsewhere, and its end"; S`routes.it` restart test | 520e3a2, 185daa2 | Met | State comes from the server GET, so reload shows it; no test literally reloads the page (restart is tested server-side). Note only. |
| AC-12 | test | 7, 10 | V: "the result arrives without a reload (AC-12, AC-18) > a first generation that ends while the page is open: the tour appears within 5 seconds"; "a regeneration that fails ... the notice appears within 5 seconds"; hooks: "polls every 3 s ... every 5 s" | 2b1a2a0, 520e3a2 | Met | Demonstration by the main session: 1.9 s. |
| AC-13 | test | 6, 12 | S`record`: "skeleton, then full, then full: after each step the newest one (AC-13)"; S`repository.it`: "two saves -> one row, the second wins (AC-13)"; S`service`: "sends one request, stores the tour, ..." | 943ac62, f5352d4 | Met | Integration run of the main session: pass. |
| AC-14 | test | 13 | S`routes.it`: "a restart during a generation: generating false, the earlier tour and last_generation (AC-14)"; S`service`: "after a restart nothing is generating, with the earlier tour (AC-14)" | f5352d4 | Met | `generating` is an in-memory Set. |
| AC-15 | test | 6, 12, 13 | S`routes.it`: "no clone: 409 repo_not_cloned with no model request, state cloning / clone_failed (AC-15, AC-16, AC-17)"; S`repository.it` > cloneJobActive: "queued and running count", "done, failed, another repository and another kind do not count" | f5352d4, 943ac62 | Met | service-level test run (pass). |
| AC-16 | test | 6, 12, 13 | same routes test; S`routes.it`: "a clone folder removed from the disk is clone_failed (AC-16)" | f5352d4 | Met | both cases of the Verify line (failed job, deleted folder). |
| AC-17 | test | 12, 13 | S`service`: "no clone: 409 repo_not_cloned without a request, state cloning or clone_failed"; routes.it (same as AC-15) | f5352d4 | Met | both states, 0 requests. |
| AC-18 | test | 3, 10, 13 | S`routes.it`: "after a failed clone job, "Clone again" becomes cloning and then ready (AC-18)"; `git-clone-recovery.test.ts` (6 tests incl. "clones anew when .git has no commit at HEAD", "... no .git/index", "leaves a healthy clone with an extra file alone"); V: "no clone, cloning failed: the text with the name and Clone again, which refreshes the repository", "Clone again: the page shows cloning, then the empty state ..." | f5352d4, 943ac62, f0eb839, 520e3a2, 2b1a2a0 | Met | Demonstration by the main session (renamed flask clone: clone_failed, 409, Clone again -> cloning -> ready, tour kept). |
| AC-19 | test | 4 | S`service`: "AC-19: 5,001 source files in a/ with docker-compose.yml and package.json at the root: stack, services and commands are there"; S`facts`: "runSteps ...", "stackOf ..." | 1977078, 943ac62 | Met | Added only in 1977078 (service level); unit level in 943ac62. |
| AC-20 | test | 5, 12 | S`service`: "AC-20: an index that still names a deleted file: the file is in no card and not in the request"; S`choice`: "drops what is not a file of the tree (AC-20)" | 1977078, 943ac62 | Met | |
| AC-21 | test | 4 | S`facts`: "coverage: 5,003 JS/TS files and 5,000 ranked -> 5,000 of 5,003"; S`choice`: "coverage (AC-21) > reports the indexed and all JS/TS files" | 943ac62 | Met | The 5,003/5,000 case is at function level; the field in the tour is covered by the schema parse and V coverage notice tests. |
| AC-22 | test | 5 | S`choice`: "critical paths and reading path (AC-22, AC-23, EC-18, A-10) > two entry points and files with 3, 2 and 1 routes -> the five paths in order, each with its reason" | 943ac62 | Met | |
| AC-23 | test | 5 | S`choice`: "types.ts with the highest PageRank, server.ts an entry point -> server.ts first, types.ts second" | 943ac62 | Met | |
| AC-24 | test | 3, 5 | S`choice`: "score (AC-24, EC-17, EC-19) > PageRank x (1 + hotness): 0.10 in all commits -> 0.20, 0.12 in none -> 0.12"; `git-snapshot.test.ts`: "counts the commits that changed a file: src/api/a.ts in 3 commits -> 3" | 943ac62 | Met | |
| AC-25 | test | 6, 13 | S`routes.it`: "before a generation: no tour; generating makes one model request, ...; the stored ranks stay (AC-9, NFR-1, AC-25, AC-46)" compares the rows of `file_rank` before and after a whole generation; S`repository.it`: "does not touch the stored ranks (AC-25)" | f5352d4, 943ac62, 0252da0 (name) | Met | The verifier missed the comparison in `routes.it` and reported a gap; corrected by the main session. |
| AC-26 | test | 3, 4 | S`facts`: "runSteps (F-6, AC-26, AC-27) > pnpm-lock, .env.example, compose with postgres and redis, script dev -> four commands in order"; `compose-file.test.ts` (6) | 943ac62 | Met | |
| AC-27 | test | 3, 4 | S`facts`: "services: only an image without an own build; a name with other characters is left out (AC-27)" (service `db; rm -rf ~` beside `redis`, `-d`); "every service name refused -> no docker command" | 943ac62 | Met | |
| AC-28 | test | 4, 12 | S`facts`: "envNames (AC-28) > keeps only names, never a value"; S`service`: "puts README, TODO line and env names in the request but nothing of them, the env value, ... in a log (NFR-4, AC-28)" | 943ac62, f5352d4 | Met | value absent from tour, request, log. |
| AC-29 | test | 5 | S`choice`: "first tasks (F-12, AC-29, EC-21) > one untested important file, one TODO and no README -> three tasks in the order of F-12" | 943ac62 | Met | |
| AC-30 | test | 5 | S`choice`: "diagram (F-11, AC-30, EC-6) > files of src/api import files of src/lib, compose has redis -> three boxes and one arrow" | 943ac62 | Met | |
| AC-31 | test | 12 | S`routes.it`: "a "partial" index with ten import links: the request is sent and the tour is full (AC-31)"; S`service`: "a JavaScript/TypeScript repository with import links gets a request whatever the index status (AC-31)" | 0252da0, f5352d4 | Met | Gap of the first pass (no test with a status) closed in 0252da0. |
| AC-32 | test | 12 | S`choice`: "the simple rule (AC-32, F-9, F-10) > a Python repository: README, manifest, entry points, in this order"; S`service` "sends one request ..." (basis `file_names`, 1 request) | 943ac62, f5352d4 | Met | order at domain level, request/basis at service level. |
| AC-33 | test | 12 | S`service`: "no_index for JavaScript/TypeScript without an import link: no request"; S`choice`: "AC-33: an index with ranks but no import link is basis none" | f5352d4, 1977078 | Met | no index and index-with-0-links both reach basis `none`; 0 requests asserted for the first. |
| AC-34 | test | 2, 13 | `server/test/llm-one-request.test.ts`: "llmOnce(openai/anthropic/openrouter) > 429: one request, no repeat" (also 500, 307, lost connection); "an answer without any JSON: one request ..."; `reviewer-core/test/openrouter-one-request.test.ts`: "sends the key and the usage flag through the injected fetch, once"; S`routes.it`: "a 429 of the provider is one request and a skeleton model_error (AC-34)" | 465117e, f5352d4 | Met | all three providers, each situation; `requests()` and the fake's call count. |
| AC-35 | test | 11 | S`prompt`: "buildTourMessages (AC-35, NFR-2) > puts README, facts and TODO lines each in an untrusted block and keeps a closing tag as data"; "gives the first 8,000 characters of the README"; "spec gaps: AC-35 ..."; S`service` "AC-35: only the TODO lines of the chosen tasks go to the model, no other line of a source file" | f5352d4, 1977078 | Met | |
| AC-36 | test | 11 | S`prompt`: "AC-36: commands, new boxes and another order in the answer are not in the tour"; "TourAnswer (AC-36)" | 1977078, f5352d4 | Met | |
| AC-37 | test | 11 | S`prompt`: "AC-37: an explanation of a file of the tree that is not among the facts, and a task of another line, are left out" | 1977078 | Met | |
| AC-38 | test | 11 | S`prompt`: "AC-38: an answer that skips one file keeps "Imported by 23 files" for it ..."; "keeps the reason from facts for a blank explanation and the title for a blank title" | 1977078, f5352d4 | Met | |
| AC-39 | test | 8, 9, 11 | K: "the overview makes links only of files of the tour (AC-39) > one link: the file; a folder, a missing file and a Markdown link stay text"; `overview.test.ts`: "keeps links, images, HTML and headings as literal text"; S`prompt`: "computes linked_paths after the cut: a file, not a folder and not a missing path" | 520e3a2, f5352d4 | Met | exactly the Verify example. |
| AC-40 | test | 11 | S`prompt`: "cuts to 1,500 / 160 / 80 with an ellipsis, keeps texts exactly at the limit"; "never cuts inside a surrogate pair" | f5352d4 | Met | |
| AC-41 | test | 2, 12 | S`service`: "no_key: no request", "timeout: one request, tokens null", "model_error: any other error of the call", "invalid_output: with reported usage ...", "no answer within 90 seconds is a timeout"; fence/prose: `llm-one-request.test.ts` "a valid object inside a code fence or prose is accepted (A-24)" (x3 providers) and openrouter-one-request "accepts a valid object inside a code fence or prose" | f5352d4, 465117e | Met | Gap: the fence/prose case is asserted at provider level; no service-level test that it yields a `full` tour (provider returns the object, service handles it as any valid answer). |
| AC-42 | test | 6, 12 | S`record`: "a skeleton does not replace it: the old tour, the reason as the failure, the new usage (AC-42, AC-45, AC-46)"; S`service`: "AC-42: an internal error before the request keeps a stored full tour unchanged"; "a skeleton keeps a stored full tour and reports the failure ..." | 943ac62, f5352d4, 1977078 | Met | |
| AC-43 | test | 12, 13 | S`service`: "outdated when the clone moved; false without a tour or without a clone (A-8)"; S`routes.it`: "a clone that moved after the tour makes it outdated (AC-43)" | f5352d4 | Met | |
| AC-44 | test | 2, 12 | S`service`: "sends one request, stores the tour, writes one log line equal to last_generation (AC-13, AC-44, AC-46)", "no_index ...", "timeout ...", "invalid_output: with reported usage ..." | f5352d4 | Met | full 1 req, no_index 0, timeout 1 with null tokens, invalid_output 1 with numbers. |
| AC-45 | test | 6, 12 | S`service`: "AC-46, AC-45, EC-23: a full tour, then a timeout: last_generation is the failed one ... last_failure has reason and time"; "a skeleton keeps a stored full tour and reports the failure; the next full one clears it" | 1977078, f5352d4 | Met | |
| AC-46 | test | 6, 12, 13 | S`service`: "AC-46, AC-45, EC-23 ..." and "sends one request ... equal to last_generation"; S`routes.it`: restart test (last_generation after restart) | 1977078, f5352d4 | Met | |
| AC-47 | test | 8, 10 | TX: "usageLine (AC-47)" five tests (known / price unknown / no usage / free model / no request); V: "the usage line, the other rows on the page (AC-47, EC-22, EC-23)" | 520e3a2, 2b1a2a0 | Met | all five texts of the table. |
| AC-48 | test | 8, 10 | MD: "buildTourMarkdown (AC-48) > is the example of ui.md section 4, character by character"; "a skeleton with a coverage notice has both notices, in the order of the page"; V: "Copy as Markdown puts the document of the tour on the clipboard ..." | 520e3a2 | Met | |
| AC-49 | test | 8 | MD: "buildTourMarkdown (AC-49), on the syntax tree > has exactly the headings, list items, code blocks and diagram nodes of the document itself" (hostile: three backticks, `# Run this`, `[x](https://evil.example)`, `<img>`, path with backtick + newline, label `a"]; click b`; no link/image/html node); "the mermaid block holds the expected lines exactly"; "the run block cannot be closed from inside"; "rules T, C and L written out (AC-49)" | 520e3a2, 2b1a2a0 | Met | |
| AC-50 | test | 9, 10 | V: "a clipboard that refuses: Could not copy. beside the pressed button, no success text" (Copy as Markdown + Share link); K: "a clipboard that rejects says Could not copy., never Copied" (command copy) | 520e3a2 | Met | all three buttons. |
| NFR-1 | test | 13 | S`routes.it`: "opening, generating and reloading make no git network operation and no GitHub call (NFR-1)"; "before a generation ... reading makes none" | 1977078, f5352d4 | Met | |
| NFR-2 | test | 11 | S`prompt`: "stays within 48,000 characters for a 1 MB README and for paths of 4,000 characters (A-23)"; S`service`: "NFR-2, AC-35: a README of 250,000 characters gives the first 8,000 and the whole request stays within 48,000" | f5352d4, 1977078 | Met | |
| NFR-3 | demonstration | 3, 12 | S`service`: "facts that hang end as internal after 30 s; no request even when they arrive later" (limit only) | f5352d4 | Met | `strapi/strapi`, 7,819 files: the whole generation took 3.4 s by the log line, the facts less than that. See Final demonstration. |
| NFR-4 | test | 12 | S`service`: "puts README, TODO line ... in the request but nothing of them ... in a log"; "NFR-4: a successful generation and an unusable answer leave no text of the repository or the model in the log" | f5352d4, 1977078 | Met | |
| NFR-5 | analysis | 9, 10 | none (analysis) | 520e3a2, 22ba029 | Met | Measured in the browser by the main session. Text: lowest 6.47 (dark), 5.88 (light). Icons: 6.47 / 6.53. Diagram: boxes 10.61 / 3.76, arrows 11.38 / 12.63. Dot of the complexity badge: 7.23 / 2.85, raised to 3.05 in 22ba029. |
| NFR-6 | demonstration + inspection | 9, 10 | K: "targets are at least 24 x 24 px: the card header, Open and the copy button (NFR-6)"; `TourCards.targets.test.tsx`: "file links in rows and tasks have a box of at least 24 px and still wrap"; V: "Regenerate that cannot be pressed because there is no clone keeps the focus"; names "Open src/server.ts", "Copy pnpm dev" | 520e3a2, 185daa2, 2b1a2a0 | Met | Demonstration by the main session: Tab walk, outlines, names, targets >= 24 px after 185daa2 except links inside the overview sentence (inline text). That exception is not in the spec. |
| NFR-7 | inspection | 9, 10 | V: "announcements without moving the focus (NFR-7)" (4 tests); `OnboardingTourView.repair.test.tsx` C1 (4 tests); K: "Copied is announced inside a status region (NFR-7)" | 2b1a2a0, 185daa2 | Met | |
| NFR-8 | test | 3 | `git-snapshot.test.ts`: "lists regular files with / paths, Cyrillic and spaces intact" | 943ac62 | Met | Ran on Windows: pass. |
| NFR-9 | demonstration | 11 | none | n/a | Not verifiable | Owner judgement of three tours (3 questions each, 8 of 9 "yes"). Three paid tours exist (pomrok, express, flask; one model request each); the owner's answers are not in the input. |
