# Verification: `specs/2026-12-15-pr-brief/plan.md` (+ `plan-client.md`)

**Conclusion:** DOES NOT CONFORM
**Baseline:** plan `specs/2026-12-15-pr-brief/plan.md` + `plan-client.md` · spec `specs/2026-12-15-pr-brief/spec.md` + `ui.md` · HEAD `ca63b65` · checked: uncommitted changes against HEAD (no commits, so the "commit" column of the AC matrix is `uncommitted` for every row)
**Counts:** Met 116 · Not met 1 · Not verifiable 22 · Waived 0 · Extra 2

The single `Not met` row is T10.P. The step's behaviour is there, but the declared `useBriefJump` signature differs from the plan (lane B reported this). Whether to accept it is for the owner (see Open questions). Without it the conclusion would be INCOMPLETE, because of the 22 rows I could not verify here. 20 of those are the browser demonstrations and paid generations you said you will run. The other 2 are G5 (red-first) and U4.

**Evidence run:** `node scripts/run-checks.mjs --base ca63b65 --it` run by me, with Docker available. Every line was `cached` on this tree (`7d95a49ee583`), which counts as evidence:
- shared-sync PASS.
- onion-layers PASS.
- server typecheck PASS, lint PASS, tests 954 passed + 8 known failures (Windows, `scripts/known-test-failures.json`).
- client typecheck PASS, lint PASS, tests 639 passed.
- server integration 204 passed.
- RESULT: PASS.

I also ran `node scripts/check-shared-sync.mjs` myself: "in sync (14 files, 4 known-diverged in baseline)".

## Matrix: ACs -> task -> test -> commit

Test files: SS = `server/test/brief-service.test.ts`, SF = `brief-facts.test.ts`, SP = `brief-prompt.test.ts`, SA = `brief-answer.test.ts`, SR = `brief-record.test.ts`, SRep = `brief-repository.it.test.ts`, SRI = `brief-routes.it.test.ts`, SRT = `brief-routes.test.ts`, SC = `contracts.test.ts`.
Client: CH = `client/src/lib/hooks/brief.test.tsx`, CT = `_components/PrBriefCard/brief-texts.test.ts`, CC = `_components/PrBriefCard/PrBriefCard.test.tsx`, CJ = `_components/PrDetailView/useBriefJump.test.tsx`, CD = `_components/DiffTab/DiffTab.test.tsx`, CF = `components/diff-viewer/FileCard/FileCard.test.tsx`, CO = `_components/OverviewTab/OverviewTab.test.tsx`, CHe = `pulls/[number]/helpers.test.ts`.
All server files are under `server/test/`. All client `_components` paths are under `client/src/app/repos/[repoId]/pulls/[number]/`.

| ID | Source | Requirement (spec text, short) | Task | Test (file: name) | Commit | Verdict | Evidence / gap |
|---|---|---|---|---|---|---|---|
| S1 AC-1 | spec AC-1 | Overview shows the PR Brief block with the elements, texts and states of ui.md s1 | 8, 10 | CC "states (AC-1)": loading, load error, empty, running, reload-while-running, regenerating, failed with/without brief | uncommitted | Not verifiable | Verify = demonstration (browser, yours). By inspection (`PrBriefCard.tsx`, `BriefStates.tsx`, `brief.json`) every state and text of s1 is there: U1 is Met. |
| S2 AC-2 | spec AC-2 | WHILE a brief is stored: s2 elements and texts | 8 | CC "the brief (AC-2, AC-52)" | uncommitted | Not verifiable | Verify = demonstration. By inspection s2 is complete (U2 Met). |
| S3 AC-3 | spec AC-3 | notices of s3, each in its situation | 7, 8 | CT "briefNotices (AC-3)" (all rows, order, `no_key` action, one-finding form); CC "failed ...", "notices of the gaps" | uncommitted | Met | `brief-texts.ts:94-120`: precedence, table order and `no_key` action as in ui.md s3. Texts equal `brief.json`. |
| S4 AC-4 | spec AC-4 | Intent, Description, Blast cards shown with or without a brief | 10 | CO "shows the brief on its own full-width row above the three cards (AC-4)", "without a brief the three cards are as before" | uncommitted | Met | `OverviewTab.tsx`: `brief` is an extra slot; intent, description and blast render unconditionally. The test is narrower than the Verify line: slots, not the three real states. The states live in `PrBriefCard`, independent of the cards. |
| S5 AC-5 | spec AC-5 | generation only on POST | 6 | SRI "AC-5, AC-39, NFR-1" (open page twice, run a review: `fetches` 0) | uncommitted | Met | The service `start` is called only from the POST handler (`routes.ts`). |
| S6 AC-6 | spec AC-6 | two POST at once: two 202, one request, one log line | 5, 6 | SS "AC-6: two starts at once"; SRI "AC-6, AC-9 ..." (`[202,202]`, `fetches` 1, 1 log line) | uncommitted | Met | `brief-service.ts:85-86` check-and-add with no await. |
| S7 AC-7 | spec AC-7 | running state also after a reload | 7, 8 | CC "a generation that is already running (reload) shows the placeholder"; SS (`generating` = in-memory Set) | uncommitted | Met | State comes from GET. |
| S8 AC-8 | spec AC-8 | result within 5 s without a reload | 7 | CH "an idle page sees a generation started elsewhere, and its end"; "polls every 3 s / 5 s" | uncommitted | Met | `brief.ts:13-15`, `refetchInterval`. |
| S9 AC-9 | spec AC-9 | one stored record, the newer | 4, 6 | SRep "two saves leave one row"; SRI (second generation, 1 row) | uncommitted | Met | `brief.repo.ts:104-119` upsert after `.for('update')`. |
| S10 AC-10 | spec AC-10 | after restart: not generating, earlier brief | 5, 6 | SS "AC-10: a new service"; SRI "AC-10: a new app ... while a regeneration hangs" | uncommitted | Met | |
| S11 AC-11 | spec AC-11 | sixth POST in a minute gets 429 | 6 | SRT "AC-11: the sixth POST within a minute gets 429" | uncommitted | Met | `routes.ts` `config.rateLimit {max:5, timeWindow:'1 minute'}`. |
| S12 AC-12 | spec AC-12 | refresh files, head, commits from GitHub before facts | 4, 5, 6 | SS "makes a brief from the refreshed facts"; SRI "AC-6, AC-9, AC-12 ...": `bodies[0]` has `src/new.ts`, `head_sha` NEW_HEAD, `pr_files` has it | uncommitted | Met | |
| S13 AC-13 | spec AC-13 | GitHub fails or 20 s: stored files + `files_not_refreshed` | 5, 6 | SS "GitHub throws / no token / hangs 21 s (late answer never written)"; SRI "AC-13" (26 stored files) | uncommitted | Met | `brief-service.ts:164-174` under `withTimeout(20_000)`; refresh is called only on success. |
| S14 AC-14 | spec AC-14 | no files: `no_files`, 0 requests | 5, 6 | SS "no files and GitHub failing"; SRI "AC-14" | uncommitted | Met | |
| S15 AC-15 | spec AC-15 | only F-1..F-5 facts, in untrusted blocks | 3 | SP "AC-15: leaves out patch, description, commit message and finding explanation; every fact stands in an untrusted block" | uncommitted | Met | `brief-prompt.ts` wraps title, files, blast, findings and intent in `wrapUntrusted`. |
| S16 AC-16 | spec AC-16 | `files_cut` with 150 and 151 | 2, 3 | SF "cuts 151 files to 150 and keeps the total"; SF "factGaps ... order"; SP "AC-16, NFR-2" | uncommitted | Met | `factGaps` `files_cut {given,total}`. |
| S17 AC-17 | spec AC-17 | degraded blast: `blast_incomplete` | 2 | SF "factGaps lists every gap" | uncommitted | Met | `brief-facts.ts:219`. Narrow: no test with a real repo without an index; it rests on `BlastService.degraded` passed through. |
| S18 AC-18 | spec AC-18 | Intent derived and stored for head before the request | 5, 6 | SS "no Intent or an older one: derived before the request"; SRI "AC-18" | uncommitted | Met | |
| S19 AC-19 | spec AC-19 | current Intent: no Intent request | 5, 6 | SS "a current Intent is reused"; SRI "AC-19" (`fetches` 1, `intentCalls` 0) | uncommitted | Met | |
| S20 AC-20 | spec AC-20 | Intent fails or 60 s: `no_intent`, no Intent text | 5 | SS "the step gives nothing / another commit / fails / hangs 61 s" | uncommitted | Met | The "model without a key" case reaches `deriveForReview` returning `undefined`: same path. |
| S21 AC-21 | spec AC-21 | Intent card shows the new Intent within 5 s | 7 | CH "useBriefFollowUp (AC-21, AC-22)": invalidates `prIntent`, `pull`, `prSmartDiff`, `prBlast` once at the end | uncommitted | Met | Narrower than the Verify line: the test checks the invalidation, not the card changing. |
| S22 AC-22 | spec AC-22 | Files changed lists the new file | 4, 6, 7 | SRI (`pr_files` has `src/new.ts`); CH follow-up invalidates `pull` | uncommitted | Met | |
| S23 AC-23 | spec AC-23 | at most one HTTP request, no repeat | 5 | SS "AC-23 ... failures of the request" (`briefRequests` 1, `maxRetries: 0`); existing `llm-one-request.test.ts` for the three providers | uncommitted | Met | No brief-specific test of 429/500/non-JSON per provider. It rests on `llmOnce` (container) and `llm-one-request.test.ts` (unchanged). |
| S24 AC-24 | spec AC-24 | only summary, risk fields, focus fields | 3 | SA "AC-24: an answer with a verdict, a score and links keeps only the agreed fields" | uncommitted | Met | |
| S25 AC-25 | spec AC-25 | unknown files left out | 3 | SA "AC-25" | uncommitted | Met | |
| S26 AC-26 | spec AC-26 | risk without a file left out | 3 | SA "AC-26" | uncommitted | Met | |
| S27 AC-27 | spec AC-27 | 5 risks, 3 files, 5 focus, first of a repeated file | 3 | SA "AC-27" | uncommitted | Met | `brief-answer.ts:85,95`. |
| S28 AC-28 | spec AC-28 | cut to 600/80/300/160 with "…" | 3 | SA "AC-28: cuts texts ...", "never cuts inside a surrogate pair" | uncommitted | Met | |
| S29 AC-29 | spec AC-29 | unknown kind -> `other` | 3 | SA "AC-29" | uncommitted | Met | |
| S30 AC-30 | spec AC-30 | line only from a current finding | 3 | SA "AC-30" (61, 70, 90 -> 61, null, null) | uncommitted | Met | |
| S31 AC-31 | spec AC-31 | no focus left: `invalid_output` | 3, 5 | SA "AC-31"; SS "invalid_output when no focus item is left" | uncommitted | Met | |
| S32 AC-32 | spec AC-32 | model text as plain text | 8 | CC "model text stays literal text" (no `a`, `img`, `strong`) | uncommitted | Met | Inspection: no `dangerouslySetInnerHTML`, no Markdown component (grep of PrBriefCard). The test uses one combined string with `<a>`, `**bold**` and `![i](..)`. |
| S33 AC-33 | spec AC-33 | ask for English | 3 | SP "AC-33: the system text asks for English" | uncommitted | Met | `brief-prompt.ts:15`. |
| S34 AC-34 | spec AC-34 | `risk_brief` choice, else openrouter / deepseek-v4-flash | 1, 5 | SS "AC-34 ..."; SC "risk_brief is the PR Brief feature ..."; `settings-models.it` | uncommitted | Met | Settings shows the same default: `client/src/lib/feature-models.ts` diff. |
| S35 AC-35 | spec AC-35 | no key: `no_key`, 0 requests, Intent untouched | 5 | SS "AC-35: no key" | uncommitted | Met | `llmOnce` is called first (`brief-service.ts:153`). |
| S36 AC-36 | spec AC-36 | model_error / timeout / invalid_output | 5 | SS "AC-23, AC-36 ..." (3 cases + 90 s timeout) | uncommitted | Met | A valid object inside a code fence is a provider behaviour (`llm-one-request.test.ts`), not repeated at the service level. |
| S37 AC-37 | spec AC-37 | failure keeps the old brief | 5 | SS "a failure keeps the old brief ..."; "internal: save false/throw" | uncommitted | Met | |
| S38 AC-38 | spec AC-38 | `last_failure` reason and time, cleared by the next start | 5 | SS same test; SS timeout test | uncommitted | Met | |
| S39 AC-39 | spec AC-39 | opening or reloading shows the brief; only GET | 6, 8 | SRI "AC-5, AC-39, NFR-1" (GET never calls GitHub); CH "only reads on mount: GET, never POST" | uncommitted | Not verifiable | Verify = demonstration (network log in the browser). The server and hook tests pass. |
| S40 AC-40 | spec AC-40 | `outdated_reasons` | 4, 5, 6 | SR (each reason, none, all three); SRI "AC-40" (including none after regeneration); SS "AC-40" | uncommitted | Met | |
| S41 AC-41 | spec AC-41 | press on a focus item opens the file, header in view | 8, 9, 10 | CC "a press on a file hands its path and line"; CF "opens a large collapsed file, blue border, focus, scrolls (AC-43)" | uncommitted | Not verifiable | Verify = demonstration (header under two sticky headers, after findings load). Code: `FileCard.tsx` scrolls up to 3 times; `fileCardTarget.scrollMarginTop = --pr-header-h + 48px`. |
| S42 AC-42 | spec AC-42 | press on a file of a risk opens that file | 8 | CC "the files of an open risk are controls with their keys" (second file `risk-0-file-1`) | uncommitted | Not verifiable | Verify = demonstration. The component test passes the second file correctly. |
| S43 AC-43 | spec AC-43 | collapsed group and 300-line file open | 9 | CD "opens the collapsed Docs group and a large file (AC-43)"; CF "opens a large collapsed file" | uncommitted | Met | |
| S44 AC-44 | spec AC-44 | line in view and marked | 9 | CF "marks the row of the line (EC-9)"; CD (`data-brief-target-line`) | uncommitted | Not verifiable | Verify = demonstration. Code: `CodeLine` class `brief-target-line` (2 s animation in `globals.css`). |
| S45 AC-45 | spec AC-45 | file not in the PR: stay on Overview, message | 10 | CJ "a file that is not in the diff: a warning, no navigation" | uncommitted | Met | `useBriefJump.ts:44-47`. |
| S46 AC-46 | spec AC-46 | arrival marked as in ui.md s4 | 9 | CF/CD (blue border, focus, line row, toast) | uncommitted | Not verifiable | Verify = demonstration. U4 is Not verifiable for the same reason. |
| S47 AC-47 | spec AC-47 | one log line with the listed fields | 5 | SS "AC-47: 3 findings, 2 outdated"; failure cases `briefRequests` 1/0/1/1 | uncommitted | Met | `brief-service.ts:322-341`: the fields match the spec. |
| S48 AC-48 | spec AC-48 | risks high -> medium -> low, stable | 3 | SA "AC-48" | uncommitted | Met | |
| S49 AC-49 | spec AC-49 | outdated findings marked in the request | 2, 3 | SF "AC-49: a review of another agent ..."; SP "AC-49: marks exactly the outdated findings" | uncommitted | Met | |
| S50 AC-50 | spec AC-50 | `findings_outdated` 2 of 3 | 2, 5 | SF "AC-50"; SS "AC-47 ... (AC-50)" | uncommitted | Met | |
| S51 AC-51 | spec AC-51 | provenance stored and returned, the same after a restart | 4, 5, 6 | SRep "a new repository on the same database reads the same brief with its provenance"; SRI | uncommitted | Met | |
| S52 AC-52 | spec AC-52 | source line | 7 | CT "sourceLine (AC-52)" (7 rows of the table) | uncommitted | Met | |
| S53 AC-53 | spec AC-53 | address with tab=diff, encoded path, line | 10 | CHe "briefFileHref (AC-53)" (`src%2Fa%20b.ts&line=61`); CJ "pushes the address without scrolling" | uncommitted | Met | |
| S54 AC-54 | spec AC-54 | Back returns to Overview at the same place | 10 | CJ "Back: restores the risk, scrolls, focuses the pressed control" | uncommitted | Not verifiable | Verify = demonstration (scroll and focus are not testable in jsdom, as the plan says). The hook test passes. |
| S55 AC-55 | spec AC-55 | address with a file opens and marks it | 9, 10 | CHe "readFileTarget"; CD "opens the collapsed Docs group ..." (the `target` prop) | uncommitted | Met | `PrDetailView.tsx` reads `file` and `line` into `target` for `DiffTab`. No test renders `PrDetailView` with the address end to end: the two halves are tested separately. |
| S56 AC-56 | spec AC-56 | file not in the list: list from the top + message | 9 | CD "a target that is not in the files: a warning toast, nothing marked (AC-56)"; CHe | uncommitted | Met | |
| S57 AC-57 | spec AC-57 | Settings row "PR Brief" + description | 1 | SC; `client/src/lib/feature-models.ts` diff; both `platform.ts` copies | uncommitted | Met | Inspection: texts verbatim. |
| S58 NFR-1 | spec NFR-1 | open/reload: 0 requests; generation with current Intent: 1 | 6, 7 | SRI "AC-5, AC-39, NFR-1", "AC-19"; CH "only reads on mount" | uncommitted | Met | |
| S59 NFR-2 | spec NFR-2 | at most 40,000 characters | 3 | SP "AC-16, NFR-2: 150 files with long paths" | uncommitted | Met | `MAX_REQUEST_CHARS`; files cut from the end. |
| S60 NFR-3 | spec NFR-3 | ends within 180 s | 5 | SS "NFR-3: ... never answer: the end within 180 s, reason timeout" (fake timers) | uncommitted | Met | 20 + 10 + 60 + 90 = 180. |
| S61 NFR-4 | spec NFR-4 | no text in the log | 5 | SS "NFR-4 ..." (ok, failing, unusable) | uncommitted | Met | |
| S62 NFR-5 | spec NFR-5 | contrast 4.5:1 / 3:1, both themes | 8 | none (analysis) | uncommitted | Not verifiable | Needs measured ratios in the browser. Inspection: `styles.ts` uses only `--text-primary`, `--text-secondary`, `--accent-text` for text. `--warn` and `--crit` appear only as icon colour (`BriefRisks.tsx:21-23`). |
| S63 NFR-6 | spec NFR-6 | keyboard, names, 24 px, focus on the opened file | 8, 9 | CC (names); CF (focus on the card) | uncommitted | Not verifiable | Verify = demonstration. Inspection: `MIN_TARGET` minHeight/minWidth, no `outline:none`, `tabIndex=-1` on the card. |
| S64 NFR-7 | spec NFR-7 | announcements in a status region, focus kept | 8 | CC "the end is announced in the status region, which exists from the first render"; "Regenerating… aria-disabled and keeps the focus" | uncommitted | Not verifiable | Verify = inspection + demonstration of the focus. The inspection part is Met (`role="status"` at `PrBriefCard.tsx:105`). The demonstration of focus after the press and the end is still open. |
| S65 NFR-8 | spec NFR-8 | stored choice stays | 1 | `settings-models.it` (PUT `risk_brief` openai -> kept); SS "AC-34" | uncommitted | Met | |
| S66 NFR-9 | spec NFR-9 | owner reads 3 briefs, 8 of 9 yes | - | none | n/a | Not verifiable | Owner judgement on a real model. Needs `#12`, `#13`, `#14` briefs and 9 answers. |

## Matrix: plan rows

| ID | Source | Requirement | Method | Evidence | Verdict | Discrepancy |
|---|---|---|---|---|---|---|
| T1.1 | plan T1 s1 | Tests: full / no-risk brief, `brief:null`, refusals, `files_cut` without numbers; settings-models.it default + stored choice | T | SC "PR Brief contract" (5 tests) + `settings-models.it.test.ts` diff; server tests green in run-checks | Met | - |
| T1.2 | T1 s2 | Write both copies; `Intent`, `BlastRadius`, `PrHistory`, `Risk`, `Risks` stay | I | `diff -rq` of the two vendor/shared dirs: `brief.ts` and `platform.ts` do not differ; `git diff` of `brief.ts`: only the old `PrBrief` replaced | Met | - |
| T1.3 | T1 s3 | check-shared-sync, vitest, typecheck | T | run-checks PASS + my own `check-shared-sync` | Met | - |
| T2.1 | T2 s1 | Facts tests (F-1, F-2, F-3, F-5, F-6, EC-17, EC-25..28, AC-49/50) | T | `brief-facts.test.ts` 20 tests (`describe` F-1, F-2, F-3, F-6, factGaps) | Met | - |
| T2.2 | T2 s2 | one reading of F-6 per review; unknown -> outdated; dates as `Date` | I | `brief-facts.ts:144-161`; SF "compares dates as dates, not as text" | Met | - |
| T2.3 | T2 s3 | Run `brief-facts.test.ts` | T | run-checks server tests | Met | - |
| T3.1 | T3 s1 | Prompt tests (AC-15, `</untrusted>`, EC-17, AC-49, 150x300, AC-33) | T | `brief-prompt.test.ts` 7 tests | Met | - |
| T3.2 | T3 s2 | System text contents (English, no invented files, limits, six kinds, severities, outdated, untrusted data, no verdict/score/links) | I | `brief-prompt.ts:14-24` | Met | - |
| T3.3 | T3 s3 | Answer tests | T | `brief-answer.test.ts` 14 tests incl. Q2 and surrogate pair | Met | - |
| T3.4 | T3 s4 | Order in `toBrief` | I | `brief-answer.ts:57-111` matches the listed order | Met | - |
| T3.5 | T3 s5 | Run both test files | T | run-checks | Met | - |
| T4.1 | T4 s1 | Integration tests (2 saves, deleted PR, other shape, restart, `listReviews`, `refreshFromGitHub`, `freshness`; record tests) | T | `brief-repository.it.test.ts` 9 tests, `brief-record.test.ts` 8 tests; integration 204 passed | Met | - |
| T4.2 | T4 s2 | external-calls: `committer_date` mapped, `committed_at` stays | T | `external-calls.test.ts` diff "getPullRequest maps the committer date ..." | Met | - |
| T4.3 | T4 s3 | run, typecheck, check-layers: 0 new violations | T | run-checks `onion-layers` PASS | Met | - |
| T5.1 | T5 s1 | Service tests (all listed cases) | T | `brief-service.test.ts` 28 tests | Met | - |
| T5.2 | T5 s2 | `start`: `getPull` 404, check-and-add, clear failure, run without await | I | `brief-service.ts:81-89` | Met | - |
| T5.3 | T5 s3 | Run never rejects; order of steps and timeouts | I | `brief-service.ts:111-263` (20 s / 10 s / 60 s / 90 s, `completeStructured` args as listed). Deviation reported: `factsAt` is taken just before the facts are read (`:195`), the plan says "after". Immaterial: a review that ends in between counts as `new_review`. | Met | - |
| T5.4 | T5 s4 | Reasons mapping; usage 0/0 = null | I+T | `brief-service.ts:228-235`, `reported()`; SS tests | Met | - |
| T5.5 | T5 s5 | One log line with the listed fields, nothing else logged | I | `brief-service.ts:322-341`; no other `log` call in the file | Met | - |
| T5.6 | T5 s6 | `state`: 404, read, `outdatedReasons`, empty without a brief | I | `brief-service.ts:91-106` | Met | - |
| T5.7 | T5 s7 | Run `brief-service.test.ts` | T | run-checks | Met | - |
| T6.1 | T6 s1 | Integration tests of the path | T | `brief-routes.it.test.ts` 8 tests | Met | The case "two PRs / AC-22 file in the tab" is covered through `pr_files`. |
| T6.2 | T6 s2 | `brief-routes.test.ts` (no DB, development): sixth POST 429, 422, 404 | T | SRT 4 tests | Met | - |
| T6.3 | T6 s3 | Run, typecheck, lint, check-layers | T | run-checks | Met | - |
| T7.1 | T7 s1 | Hook and text tests | T | CH 7 tests, CT 17 tests | Met | - |
| T7.2 | T7 s2 | `t` via `createTranslator` + real `brief.json` | I | CT/CH imports of `brief.json` | Met | - |
| T7.3 | T7 s3 | Run | T | run-checks client tests | Met | - |
| T8.1 | T8 s1 | Component tests (states, risks, names, AC-32, aria-disabled, status region, focus to block, `onOpenFile`) | T | CC 17 tests | Met | - |
| T8.2 | T8 s2 | Long paths wrap; stack below 480 px; severity word beside the icon | I | `styles.ts` `overflowWrap: "anywhere"`; word in `BriefRisks.tsx:70`. The 480 px rule was not found by name (not re-checked in the browser) | Met | - |
| T8.3 | T8 s3 | Run | T | run-checks | Met | - |
| T9.1 | T9 s1 | DiffTab / FileCard tests (AC-43, blue border + focus, line row, EC-9, AC-56 toast, EC-10, EC-8) | T | CD "arriving from the PR brief" 3 tests; CF "target" 4 tests | Met | - |
| T9.2 | T9 s2 | scroll-margin, scroll again after findings/comments, `preventScroll`, ~2 s highlight, reduced motion | I | `FileCard.tsx` effect (`again < 2`, `focus({preventScroll:true})`), `styles.ts` `scrollMarginTop`, `globals.css` keyframes + `prefers-reduced-motion` | Met | The group header height is hard-coded as 48 px. |
| T9.3 | T9 s3 | Run | T | run-checks | Met | - |
| T10.1 | T10 s1 | Tests: href, not-in-diff, push with `scroll:false`, tab change `replace` without file/line, address parsing, Overview cards | T | CHe, CJ 5 tests, CO. The test of the tab change: CJ "a tab change by the user forgets the way back" (the `replace` call itself is in `PrDetailView.setTab`, not under test) | Met | - |
| T10.2 | T10 s2 | After Back: restore risk, scroll once, focus `[data-brief-key]`, clear; same item again jumps again (EC-11) | I+T | `useBriefJump.ts:57-89`; CJ "Back ..." and "pressing the same item again" | Met | - |
| T10.3 | T10 s3 | Run, typecheck, lint | T | run-checks | Met | - |
| T10.P | T10 "Produces" | `useBriefJump({ files, repoId, number })` -> `{ open(target), returnState, restore() }` | I | `useBriefJump.ts:34,92`: input also takes `tab`; returns `{ open, openRisk, setOpenRisk, returnState, discard }`; there is no `restore()` in the result | Not met | Required: that signature. Observed: another input and result. Behaviour of s2 is met: the hook restores on its own. Reported by lane B. |
| F1 | T1 Files | brief.ts, platform.ts (2 copies), feature-models.ts, 2 tests | I | all changed, identical copies | Met | - |
| F2 | T2 Files | brief-facts.ts + test | I | exist | Met | - |
| F3 | T3 Files | brief-prompt.ts, brief-answer.ts + 2 tests | I | exist | Met | - |
| F4 | T4 Files | brief.repo.ts, brief-record.ts, octokit.ts, pulls/repository.ts, pulls/ports.ts, reviews/ports.ts, container.ts, 2 tests + external-calls | I | all exist or are changed | Met | `container.ts` getters `briefs`, `pullRefresh`, `blastView` and the 3 overrides present. |
| F5 | T5 Files | brief-service.ts + test | I | exist | Met | - |
| F6 | T6 Files | routes.ts, schemas.ts, 2 tests | I | exist | Met | - |
| F7 | T7 Files | hooks/brief.ts, brief-texts.ts, query-keys, hooks/index, brief.json, toast.tsx, 2 tests | I | exist | Met | - |
| F8 | T8 Files | PrBriefCard.tsx, BriefRisks, BriefFocusList, BriefNotices, BriefStates, styles, index, test | I | exist | Met | Two more files exist: `types.ts`, `test-fixtures.ts` (see Reverse trace). |
| F9 | T9 Files | DiffTab, SmartDiffGroups, DiffViewer, FileCard, CodeLine, globals.css, 2 tests | I | all changed | Met | Three more diff-viewer files changed (see Reverse trace). |
| F10 | T10 Files | useBriefJump.ts + test, OverviewTab, PrDetailView, helpers.ts + 3 tests | I | all exist or are changed | Met | `constants.ts` and `prReview.json` also changed. |
| G1 | plan Global: no migration | I | `git status`: nothing in `server/src/db/**` | Met | - |
| G2 | vendor/shared only in Task 1, identical | I+T | both copies identical for `brief.ts`, `platform.ts`; `adapters.ts` untouched; `check-shared-sync` OK | Met | - |
| G3 | lint/layer baselines, `known-test-failures.json` not edited | I | no changes in `scripts/`, `.claude/`, eslint configs; `known-violations.json` unchanged | Met | - |
| G4 | Intent, Blast, Smart Diff, reviews, `GET /pulls/:id` behave as today | I | the diff touches none of them; `replaceDetail` now shares `writeDetail` (same body); passing integration tests | Met | - |
| G5 | each task writes failing tests first | - | cannot be told from the final tree; both reports say tests were written together with the code | Not verifiable | Needs the history of the work, which I do not have. |
| G6 | no test calls a real model, GitHub, the network | I | tests use fakes (`llmFetch`, `FakeGitHub`, stubbed `fetch`) | Met | - |
| G7 | do not touch other work, `.claude/**`, `CLAUDE.md`, `specs/**`, `mcp/`, `e2e/` | I | `git status`: none changed apart from the plan's own `specs/2026-12-15-pr-brief/` | Met | - |
| G8 | secrets never in git, DB, log | I | NFR-4 test; no key handling added | Met | - |
| G9 | no commits, pushes, PRs | I | HEAD is still `ca63b65` | Met | - |
| G10 | client: do not change `vendor/**` or `feature-models.ts` (Task 1 owns) | I | changed only as Task 1 requires | Met | - |
| G11 | client: do not touch `server/**` etc. | I | lane B changed only `client/` | Met | - |
| G12 | client: lint rules not edited | I | no config changes | Met | - |
| V1 | Verification: `run-checks --base ca63b65 --it` | T | RESULT: PASS (above); `packages: server, client` | Met | The other uncommitted work (`extract.test.ts`) passes inside it. |
| V2 | AC-1, AC-3, AC-7, AC-8, NFR-7 in the browser on `#12` | - | needs a running stack | Not verifiable | Browser. |
| V3 | AC-2, AC-52 with a brief with and without risks | - | - | Not verifiable | Browser. |
| V4 | AC-39, NFR-1 reload: only GET | - | - | Not verifiable | Browser network log. |
| V5 | AC-41, 42, 44, 46 | - | - | Not verifiable | Browser. |
| V6 | AC-54 Back | - | - | Not verifiable | Browser. |
| V7 | NFR-5 contrast | - | - | Not verifiable | Browser. |
| V8 | NFR-6 keyboard | - | - | Not verifiable | Browser. |
| V9 | NFR-9 and budget (at most 10 brief requests) | - | - | Not verifiable | Paid generations: NFR-9 and the budget line count in the API log. |
| O1 | Out of scope: spec non-goals, e2e, no change of `GET /pulls/:id`, Intent, Blast, Smart Diff | I | no e2e, no change there. The spec non-goals (no auto generation, no history, no verdict banner) are respected: no code path generates without POST; the block has no verdict or score | Met | - |
| U1 | ui.md s1 states, AC-1 | I+T | `PrBriefCard.tsx`, `BriefStates.tsx`; texts equal `brief.json`; tests in CC | Met | Visual check is for the demonstration. |
| U2 | ui.md s2 summary, risks, focus, source line, AC-2 | I+T | `BriefRisks.tsx`, `BriefFocusList.tsx`; icon map per kind; names "Why this is a risk: {title}" and "Open {path}[:{line}] in Files changed"; "No notable risks flagged." | Met | - |
| U3 | ui.md s3 notices and reasons, AC-3 | I+T | `brief-texts.ts`, `BriefNotices.tsx`; "Open Settings" link to `/settings/api-keys` | Met | - |
| U4 | ui.md s4 arrival, AC-46 | I+T | blue border, focus, line highlight, warning toast text, address, Back: all in code and tests | Not verifiable | "Header below the sticky headers" and the 2 s highlight need the browser. |

## Reverse trace

| Changed file / hunk | Maps to | Verdict |
|---|---|---|
| `*/src/vendor/shared/contracts/brief.ts`, `platform.ts` (both copies) | T1.2, F1, S57 | - |
| `client/src/lib/feature-models.ts` | T1, S34, S57 | - |
| `server/test/contracts.test.ts`, `settings-models.it.test.ts`, `external-calls.test.ts` | T1.1, T4.2 | - |
| `server/src/modules/reviews/domain/brief-{facts,prompt,answer,record}.ts`, `repository/brief.repo.ts`, `brief-service.ts` | F2-F5 | - |
| `server/src/adapters/github/octokit.ts` (1 line) | T4.2 | - |
| `server/src/modules/pulls/{repository,ports}.ts`, `reviews/{ports,routes,schemas}.ts`, `container.ts` | F4, F6 | - |
| `server/test/brief-*.test.ts` (8 files) | T2-T6 | - |
| `client/src/lib/hooks/{brief.ts, brief.test.tsx, index.ts, query-keys.ts}`, `lib/toast.tsx`, `messages/en/brief.json` | F7 | - |
| `_components/PrBriefCard/*` (apart from the two below) | F8 | - |
| `_components/PrBriefCard/types.ts`, `test-fixtures.ts` | none (not in the T8 Files list; declared by lane B) | Extra |
| `DiffTab.tsx`, `SmartDiffGroups.tsx`, `DiffViewer.tsx`, `FileCard.tsx`, `CodeLine.tsx`, `globals.css`, their tests | F9 | - |
| `components/diff-viewer/helpers.ts`, `index.ts`, `styles.ts` | T9.1/T9.2 (needed by them), not in the T9 Files list | - (undeclared in the plan's Files list) |
| `OverviewTab.tsx` + test, `PrDetailView.tsx`, `useBriefJump.ts` + test, `helpers.ts` + test | F10 | - |
| `pulls/[number]/constants.ts` (`TAB_DIFF`), `messages/en/prReview.json` (`diff.fileNotInDiff`) | T10.1, S45 (needed by them), not in the T10 Files list | - (undeclared in the plan's Files list) |
| `PrBriefCard/test-fixtures.ts` hunk: also a test file appended by heredoc (lane B report) | content passes lint/tests | - |
| `server/INSIGHTS.md`, `platform/code-extract.ts`, `test/extract.test.ts`, `specs/2026-12-15-module-l05-demo/`, `specs/2026-12-15-pr-brief/` | excluded by you | - |

Nothing bent to pass: `git diff` of test files has only added lines (no removed assertion, no `.skip`/`.todo`). The only old line replaced is the `risk_brief` default assertion in `settings-models.it.test.ts`, which the plan asks for (lines 55-58). No changes in `vitest.config.*`, `known-violations.json`, `depcruise.onion.cjs`, eslint configs or `shared-sync-baseline.json`.

## Spec items not in the plan

None. Every AC and NFR is named in the plan's Requirements table. I verified all against the code and listed them as S1-S66.

## Broken verification steps

None. The paths and commands I used from the plan worked. Note for you: the plan's file-by-file commands run `pnpm exec vitest run ...` per package; I relied on `run-checks`, which covers them.

## Open questions

- T10.P: the plan's "Produces" for `useBriefJump` names `{ open(target), returnState, restore() }` and an input without `tab`. The code returns `{ open, openRisk, setOpenRisk, returnState, discard }` and takes `tab`, which makes the hook restore by itself (a justified choice reported by lane B). Do you accept this deviation (a `Waived` needs your quoted decision), or should the plan be amended? No other row depends on the signature.
- G5 (tests first): both reports say tests came with the code. If it matters, the owner decides whether to accept it. I cannot check it from the tree.
- AC-23 and AC-36 ("for each configurable provider"; "a valid object inside a code fence"): covered by the existing `llm-one-request.test.ts` through `llmOnce`, not by a brief test per provider. If you want it per brief, a plan row is missing.
- S13/AC-13 and the code agree, but the plan's Task 5 text for `no_key` says "GitHub and Intent untouched": confirmed by the order of calls.
- Undeclared files (T9: three diff-viewer files; T10: `constants.ts`, `prReview.json`) are small and needed by the steps; the plan's Files lists were incomplete.

---

# Verification (re-check, round 1): `specs/2026-12-15-pr-brief/plan.md` (+ `plan-client.md`)

**Conclusion:** DOES NOT CONFORM
**Baseline:** plan `specs/2026-12-15-pr-brief/plan.md` + `plan-client.md` · spec `specs/2026-12-15-pr-brief/spec.md` + `ui.md` · HEAD `ca63b65` · checked: uncommitted changes against HEAD, after the round-1 fixes
**Counts (whole matrix):** Met 126 · Not met 1 · Not verifiable 13 · Waived 0 · Extra 2
(Before the fixes: Met 116 · Not met 1 · Not verifiable 22. Row V9 is now split in two: V9a budget, V9b NFR-9. That makes 140 rows.)
**Carried over:** every row of the first matrix not listed below keeps its verdict. That covers all server rows (no server file changed: `git status` shows the same server files as before) and all other client rows.

The one `Not met` row is still T10.P (declared signature of `useBriefJump`). The fix does not change the signature, and `Waived` needs a quoted owner decision.

## Evidence of this re-check
- `node scripts/run-checks.mjs --base ca63b65` (cached on tree `920394ff817b`, so it counts as my evidence). shared-sync, onion-layers, server typecheck, lint and tests (954 passed + 8 known failures), client typecheck, lint and tests (640 passed): all PASS. RESULT: PASS.
- The integration tests (`--it`) were not rerun by me for this tree: no server file changed since my first run (204 passed, cached). A second `--it` run I started is still running in the background and I did not wait for it.
- I read the changed files: `useBriefJump.ts`, `useBriefJump.test.tsx` (test list), `PrBriefCard.tsx`, `styles.ts`.
- `git diff` of tests: nothing removed or skipped in the changed test file by grep of the test titles. The new test is "Back: restores the scrollTop of the scrolling container, not the window (AC-54)".
- Browser rows below are based on the main-session demonstration reported in the re-check message. I did not observe them myself. The message holds observations only, no owner waiver.

## Matrix (rows verified anew)
| ID | Requirement | Method | Evidence | Verdict | Discrepancy (old verdict) |
|---|---|---|---|---|---|
| T10.2 | After Back: restore risk, scroll once, focus the pressed control, clear; same item again jumps again | I + T | `useBriefJump.ts:57-93`: `open` saves the `scrollTop` of the nearest scrolling ancestor (`scrollParent`, window fallback). `restore` sets it back, focuses the control, then `scrollIntoView({block:"nearest"})`. Tests in `useBriefJump.test.tsx` incl. the new container test; client 640 passed | Met | (was Met) behaviour now also correct when the app shell scrolls an inner element |
| T10.P | `useBriefJump({ files, repoId, number })` -> `{ open(target), returnState, restore() }` | I | `useBriefJump.ts:34-42,111`: input still has `tab`; result still `{ open, openRisk, setOpenRisk, returnState, discard }`; no `restore()` | Not met | (was Not met) unchanged: required that signature, observed another one |
| T8.1 / U1 | Status region exists from the first render and holds the start and end messages; the running text is not drawn twice (ui.md s1) | I + T | `PrBriefCard.tsx:111` `<p role="status" style={s.srOnly}>`; `styles.ts:48-56` clip rect, 1 px, absolute. The component tests for the region ("the end is announced in the status region ...") still pass in the 640. Demonstration: the region computes to position absolute, clip rect(0,0,0,0); "Generating the brief…" shown once | Met | (was Met) |
| S1 AC-1 | PR Brief block with the elements, texts and states of ui.md s1 | D | Main-session demonstration on `#12`: empty state "No brief yet" + "Generate brief", press shows the running placeholder text. The other states (load error, failed) are by tests and inspection (first matrix). | Met | (was Not verifiable) not every state was seen in the browser; the rest rests on tests + U1 |
| S2 AC-2 | WHILE a brief is stored: s2 elements and texts | D | Demonstration: summary, 5 risks with severity words (high, medium, low), Review focus with 3 numbered items with lines, source line. The "brief without risks" case was not demonstrated; it is covered by the test "without risks: 'No notable risks flagged.'" | Met | (was Not verifiable) |
| S39 AC-39 | open or reload shows the stored brief, only a GET | D + T | Demonstration: several reloads, only `GET /pulls/:id/brief` in the network log; the one POST is the button press. `brief-routes.it` and `brief.test.tsx` as before | Met | (was Not verifiable) |
| S41 AC-41 | press on a focus item opens the file, header in view | D | Demonstration: item pushed `?tab=diff&file=server%2Fmonitoring.ts&line=14`; card focused; "also after findings and comments have loaded" not reported separately, covered by the re-scroll in `FileCard.tsx` (tested, not seen) | Met | (was Not verifiable) |
| S42 AC-42 | press on a file of a risk opens that file | D | Demonstration: `risk-3-file-0` (`server/store.ts`) opened `?tab=diff&file=server%2Fstore.ts`, card focused, top at 243 px, below the sticky headers | Met | (was Not verifiable) |
| S44 AC-44 | line in view and marked | D | Demonstration: `.brief-target-line` present, top about 466 px of 900 (in view). The look of the mark and the 2 s fade were not reported | Met | (was Not verifiable) the mark is shown by class, not by a colour observation |
| S46 AC-46 | arrival marked as in ui.md s4 | D | Reported: card focused, line mark present, address with file and line. Blue border colour, the 2 s highlight and the "File not in this PR's diff" toast in the browser were not reported | Not verifiable | (was Not verifiable) |
| S54 AC-54 | Back returns to Overview at the same place, same open risk | D + T | Before the fix the control stood at −749 / −779 px after Back (reproduced twice). After the fix: 464 px before the jump and 464 px after Back, focused, with a risk file pressed (`risk-3-file-0`). Test "Back: restores the scrollTop of the scrolling container" passes | Met | (was Not verifiable) |
| U4 | ui.md s4 arrival | D | Header below the sticky headers: 243 px (shown). Blue border, the exact highlight and the toast not reported | Not verifiable | (was Not verifiable) |
| V4 | AC-39, NFR-1 reload: only GET | D | see S39 | Met | (was Not verifiable) |
| V6 | AC-54 Back | D | see S54 (the risk-file case was pressed; the "last item" case not named separately in the report) | Met | (was Not verifiable) |
| V9a | Budget: at most 10 brief requests, default model | D | Reported: 3 brief requests (`#12`, `#13`, `#14`), model `deepseek/deepseek-v4-flash` via `openrouter`, about $0.0005 each, outcome "brief", gaps []. The log line has all fields and no text (as the code at `brief-service.ts:322-341`) | Met | (was part of V9, Not verifiable) |
| V9b | NFR-9: owner reads the 3 briefs, 8 of 9 yes | - | the owner has not answered | Not verifiable | (was part of V9) |
| V2, V3, V5, V7, V8 | browser rows | - | V2: failed / no-key / reload-while-running (AC-7) not demonstrated; V3: no "brief without risks"; V5: AC-46 open; V7, V8: not demonstrated | Not verifiable | (were Not verifiable) |
| S7 AC-7 | running state after a reload | T | not demonstrated in the browser (the generation ended first); stays Met by tests (first matrix) | Met | (was Met) |
| S62 NFR-5, S63 NFR-6, S64 NFR-7, S66 NFR-9 | accessibility measurements and the owner's judgement | - | contrast numbers, the full keyboard walk, the focus after press and end: not demonstrated; NFR-9 needs the owner | Not verifiable | (were Not verifiable) |
| G5 | tests first | - | nothing in the tree shows it | Not verifiable | (was Not verifiable) |

## Reverse trace (changed since the first matrix)
| Changed file | Maps to | Verdict |
|---|---|---|
| `_components/PrDetailView/useBriefJump.ts`, `useBriefJump.test.tsx` | T10.2, S54 | - |
| `_components/PrBriefCard/PrBriefCard.tsx`, `styles.ts` | T8.1, U1, S64 | - |
| `PrBriefCard/types.ts`, `test-fixtures.ts` | none | Extra (as before) |
| root `INSIGHTS.md` (new in the diff; `git diff` shows 5 added lines) | none of the rows: other work of the owner | - (excluded like `server/INSIGHTS.md`) |

Bent to pass: nothing. The fix adds a test and changes no assertion.

## Spec items not in the plan
None.

## Broken verification steps
None.

## Open questions
- T10.P: still open, as in the first matrix. The fix keeps the hook's signature as implemented (`tab` in, `discard` and `openRisk` out). The owner decides whether to accept it with a quoted decision, or to amend the plan.
- AC-46 / U4: the demonstration did not report the blue border colour, the 2 s highlight or the "File not in this PR's diff" toast. Please look at them, or say they were seen.
- G5 and the rows AC-7 (browser), NFR-5, NFR-6, NFR-7, NFR-9 stay with the owner, as you said.

---

## Fix round 2 — main-session note (not a plan-verifier run)

Found by the main session in the browser after the verifier's re-check, fixed by an `implementer` in fix mode, checked again in the browser:

| ID | Requirement | Before | After |
|---|---|---|---|
| F3 (major) | AC-44, AC-46, ui.md s4: with reduced motion the line mark appears for about 2 s without a fade | `client/src/vendor/ui/styles.css:287-292` forces `animation-duration: 0.01ms !important`, so `.brief-target-line` computed `1e-05s` and was never visibly marked | `globals.css`: `animation-duration: 2s !important` on the class. In the browser (reduced motion on): duration `2s`, background `rgba(59,130,246,.12)` with a 3 px blue inset at arrival, back to the plain row after 2.5 s. No automated test (jsdom computes no cascade) |
| F4 (minor) | AC-56: one warning for a file not in the diff | "File not in this PR's diff" shown twice at once (StrictMode double effect) | `DiffTab.tsx` guards the toast with a ref per target. Test "the not-in-diff warning is raised once even under StrictMode (AC-56)". In the browser: shown once |

Also seen after round 1: AC-46 / U4 card border `rgb(59,130,246)` with focus on the card; header below the sticky headers (243 px).

`node scripts/run-checks.mjs --base ca63b65` after round 2: RESULT PASS (server 954 + 8 known failures, client 641). The integration tests were not rerun: no server file changed since the `--it` run (204 passed).

---

# Verification (re-check, round 2): `specs/2026-12-15-pr-brief/plan.md` (+ `plan-client.md`)

**Conclusion:** INCOMPLETE
**Baseline:** plan `specs/2026-12-15-pr-brief/plan.md` + `plan-client.md` (T10 "Produces" amended 2026-12-15) · spec `specs/2026-12-15-pr-brief/spec.md` + `ui.md` · HEAD `ca63b65` · checked: uncommitted changes against HEAD, after fix round 2
**Counts (whole matrix, 140 rows):** Met 130 · Not met 0 · Not verifiable 10 · Waived 0 · Extra 4
(After round 1: Met 126 · Not met 1 · Not verifiable 13 · Extra 2.)
**Carried over:** every row not listed below keeps the verdict of the earlier matrices. All server rows are carried over: no server file changed since my first run (`git status`: same server files).

No row is `Not met` any more. The conclusion is INCOMPLETE only because 10 rows need things I cannot get here: an owner judgement, measurements and walks in the browser, or the history of the work. They are listed under "Still Not verifiable".

## Evidence of this re-check
- `node scripts/run-checks.mjs --base ca63b65` (cached on tree `36c1b8a59db2`): shared-sync, onion-layers, server typecheck, lint, tests (954 passed + 8 known failures), client typecheck, lint, tests (641 passed): all PASS. RESULT: PASS.
- The server integration tests (204 passed) were run by me at the end of round 1 on the previous tree. No server file has changed since then, so I did not rerun them.
- Read: `plan-client.md:120`, `useBriefJump.ts`, `PrDetailView.tsx`, the `git diff` of `globals.css` and `DiffTab.tsx`, the new test in `DiffTab.test.tsx`, `vendor/ui/styles.css:287-293`.
- Browser rows come from the main-session demonstration given in your message. I did not observe them. They are observations, not an owner waiver.

## Matrix (rows verified anew)
| ID | Requirement | Method | Evidence | Verdict | Discrepancy (old verdict) |
|---|---|---|---|---|---|
| T10.P | Produces of Task 10: the `useBriefJump` signature | I | `plan-client.md:120` now says: `useBriefJump({ files, repoId, number, tab })` -> `{ open(target), openRisk, setOpenRisk(next), returnState, discard() }`, restores by itself when `tab` is `overview`, with a dated note quoting "Fix the plan". `useBriefJump.ts:34-42` (input `files, repoId, number, tab`) and `:111` (result `open, openRisk, setOpenRisk, returnState, discard`) agree. `PrDetailView.tsx:65` passes exactly `{ files, repoId, number, tab }`; `:74` uses `jump.discard()`; `:167` uses `jump.openRisk`, `jump.setOpenRisk`, `jump.open`. No other part of the plan changed in the sections I rely on | Met | (was Not met). The row is `Met` because the required text itself was amended by the owner's decision, not because it was waived. |
| S46 AC-46 | The Files changed tab marks the file opened from the brief as ui.md s4 | D | Main-session demonstration on `#12`: card border `rgb(59,130,246)`, focus on the card, file in the address (with and without a line, earlier round), header under the sticky headers (243 px, round 1), line mark with computed duration 2 s, background `rgba(59,130,246,.12)` and a 3 px blue inset on arrival, plain again after 2.5 s (reduced motion), toast once for a file not in the diff. Code: `globals.css` keyframes `briefTargetLine` hold the fill to 70% of 2 s | Met | (was Not verifiable). Not seen: the fade with normal motion. By inspection `.brief-target-line { animation: briefTargetLine 2s ease-out 1 }` has the same start state as the one seen. |
| U4 | ui.md s4 arrival | D | as AC-46: border, focus, header position, line mark, toast, address, Back | Met | (was Not verifiable) |
| V5 | AC-41, 42, 44, 46 in the browser | D | AC-41, 42, 44 Met in round 1; AC-46 Met now | Met | (was Not verifiable) |
| S44 AC-44 | line in view and marked (reduced motion) | I + D | `globals.css`: `@media (prefers-reduced-motion: reduce) { .brief-target-line { animation: briefTargetLineStatic 2s step-end 1; animation-duration: 2s !important; } }`. `vendor/ui/styles.css:287-293` sets `*{animation-duration:0.01ms !important}` in that media query; a class selector beats `*` when both are `!important`, so 2 s holds. Seen in the browser: 2 s, gone at 2.5 s | Met | (was Met) now confirmed against the `!important` reset |
| S56 AC-56 | file not in the list: list from the top + message, nothing marked, one toast | T + D | `DiffTab.tsx`: `warnedFor` ref keyed by `path:line` and reset when `missing` turns false; the new test "the not-in-diff warning is raised once even under StrictMode (AC-56)" (wraps the tree in `React.StrictMode`, expects `warning` called once). Client tests 641 passed. Demonstration: list from the top and one toast | Met | (was Met) |

## Still Not verifiable (10)
| ID | Why | What would settle it |
|---|---|---|
| NFR-5 (S62) | contrast numbers not measured | ratios of the colours used, dark and light theme |
| NFR-6 (S63) | the full keyboard walk (generate, open a risk, jump, focus on the opened file) not done | one keyboard-only run |
| NFR-7 (S64) | focus after the press and after the end not demonstrated (the inspection part, `role="status"`, is Met) | one run with the keyboard |
| NFR-9 (S66) | the owner has not answered | 9 answers (8 of 9 "yes") on `#12`, `#13`, `#14` |
| V2 | AC-7 reload during a running generation, failed and no-key states in the browser: not done (covered by tests only) | the browser run |
| V3 | a real brief without risks (`#13` / `#14`) not shown (covered by the test "without risks") | one real brief without risks |
| V7 | = NFR-5 | as NFR-5 |
| V8 | = NFR-6 | as NFR-6 |
| V9b | = NFR-9 | as NFR-9 |
| G5 | tests written first: nothing in the final tree shows it; both reports say they were written with the code | the history of the work |

## Reverse trace (changed since round 1)
| Changed file | Maps to | Verdict |
|---|---|---|
| `client/src/app/globals.css` (reduced-motion rule) | T9.2, S44, S46 | - |
| `DiffTab/DiffTab.tsx` (`warnedFor` ref), `DiffTab/DiffTab.test.tsx` (StrictMode test) | T9.1, S56 | - |
| `specs/2026-12-15-pr-brief/plan-client.md` (Task 10 "Produces") | T10.P | - |
| `INSIGHTS.md`, `client/INSIGHTS.md` (notes of the main session, 15 added lines in total) | none | Extra (declared by the main session) |
| `PrBriefCard/types.ts`, `test-fixtures.ts` | none | Extra (as before) |
| `server/INSIGHTS.md`, `server/src/platform/code-extract.ts`, `server/test/extract.test.ts`, `specs/2026-12-15-module-l05-demo/` | excluded by you | - |

Nothing bent to pass: the new test is an addition; no assertion removed, no `.skip`; `scripts/`, `.claude/`, lint and layer baselines unchanged.

## Spec items not in the plan
None.

## Broken verification steps
None.

## Open questions
- None about the plan or the spec. The amended T10 text is consistent with the code and with `PrDetailView.tsx`.
- For your decision: AC-46 and U4 are `Met` although the fade with normal motion was not seen (only the reduced-motion mark, which the browser pane always reports). If you want that seen, it is one look in a browser with normal motion.

---

## Browser checks after the round-2 re-check — main-session note (not a plan-verifier run)

Done by the main session on 2026-12-15 for rows the verifier left as `Not verifiable`. The verifier's counts above are unchanged; it has not seen these observations.

| Rows | What was done | Observed |
|---|---|---|
| NFR-5 (S62, V7) | `#12`, stored brief with one risk open; ratios computed from the rendered colours of every text and icon in the block, both themes | lowest text 5.98:1 dark, 6.53:1 light (needed 4.5:1); lowest icon 4.9:1 dark, 3.05:1 light (the amber Medium icon; needed 3:1). Not measured: the empty, failed and notice states |
| NFR-6 (S63, V8) | `#13`, real key presses only: Tab to Regenerate, Enter, Tab to the arrow of a risk, Enter, Tab to a focus item, Enter | every control reached in reading order, 2 px blue focus outline, names hold the file, the risk opened, the opened file's card has the focus and line 13 is in view. Every control measured on `#12` is at least 24 px high and 36 px wide |
| NFR-7 (S64) | the same run, focus and status region logged every 100 ms | press: "Generating the brief… You can leave this page."; end: "The brief is ready."; the focus stayed on the button both times (it is `aria-disabled`, not `disabled`, while running) |
| AC-7 (part of V2) | `#14`, reload right after the `POST` was accepted | the reloaded page showed "Regenerating…" and the running text over the stored brief, then the ready state 3 s later; no second `POST` |
| AC-54 | `#13`, Back after the keyboard jump | focus on the same item, the risk still open |
| NFR-9 (S66, V9b) | the owner was asked whether the briefs of `#12`, `#13` and `#14` pass the NFR-9 reading (three yes/no questions per brief) | the owner's answer, 2026-12-15: "Yes, all 9". Needed: 8 of 9. The file given for the reading held the regenerated briefs of `#13` and `#14` (06:59:09Z and 07:00:19Z) |

Paid generations so far: 6 of the budget of 10 (`#12` x1, `#13` x2, `#14` x3).

Still open: failed and no-key states in the browser (rest of V2), a real brief without risks (V3), G5 (tests first), the fade of the line mark with normal motion.
