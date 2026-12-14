# Cross-model review of the plan

**Reviewer:** `openai/gpt-6.2-sol` through OpenRouter, reasoning effort high, 2026-12-14; one request, 77,904 input and 7,259 output tokens, $0.27.
**Input:** `spec.md`, `ui.md`, the first version of `plan.md` and 19 code files with line numbers.
**Verdicts:** `implementation-planner` checked each finding against the code and the spec: 8 accepted, 7 accepted in part, none rejected as a whole.

| Finding | Verdict | Why | Change in `plan.md` |
|---|---|---|---|
| X-1 job deadline does not stop the work | accepted, simpler fix | `platform/jobs.ts` frees the slot on timeout while the handler goes on; waiting in the queue is not counted | no `JobRunner`: starts at once, 30 s for facts and 90 s for the model (A-2, Task 12) |
| X-2 failure before the handler keeps `generating` | accepted | the status writes of `jobs.ts` run before the handler | gone together with `JobRunner` |
| X-3 clone repair can delete a running clone | accepted | every refresh enqueues a clone, 3 slots | calls for one folder run one after another (Task 3) |
| X-4 JSON inside a fence or prose is accepted | in part, the owner decided | AC-41 could be read two ways | accepted as valid (A-24); AC-41 amended |
| X-5 one HTTP dispatch is not enforced | accepted | `node-fetch` follows redirects | `singleDispatch`: one request, `redirect: 'error'`, counted (Task 2) |
| X-6 usage lost or changed | in part | 0/0 cannot be real usage of a non-empty request; a price from the static table is allowed by EC-22 | one `at` for log and record, usage also without `choices` (Tasks 2, 12) |
| X-7 index reads are not pinned | in part | the indexer itself writes its tables in separate transactions | one read in one transaction (Task 6); the rest is in Risks |
| X-8 a stale GET stops the polling | accepted | no refetch on focus, a late GET can overwrite the flag | `cancelQueries`, 3 s while running, 5 s otherwise (A-17, Task 7) |
| X-9 failure of the save | accepted, smaller fix | not described | second write as `internal` with the same usage, the log line always (Tasks 12, 13) |
| X-10 TODO in a string is not a comment | accepted | F-12 says "comment line" | comment signs by language, state of blocks and literals (A-4, Task 5) |
| X-11 resync hook times out after success | accepted, the shared hook stays | the first `updatedAt` seen becomes the baseline | "Resync index" waits for the index state (Task 10) |
| X-12 no framing in `git log` | accepted | the format was not given | `--format=//%H`, tests (Task 3) |
| X-13 folders as links | accepted, the owner decided | "no links except to known files" | files only (A-15, Task 11); AC-39 amended |
| X-14 counting elements proves too little | accepted | an extra diagram line or raw HTML stays unseen | check of the syntax tree and the exact diagram text (Task 8) |
| X-15 two owners of construction | in part | the plugin creates the service, as the onion skill says | rule (2) reworded; `Log` in `ports.ts` (Task 6) |

The review below is kept word for word. Line numbers of the plan refer to its first version.

---

## Findings

**X-1 — blocker — A-2, Tasks 3 and 12: The job deadline does not stop generation.** Task 12 explicitly ignores the abort signal. `jobs.ts:20–29,131–157` says the runner releases the slot when the timer fires even if the handler is still working. The handler can then start a paid call, save a result, or keep `generating: true` after the deadline. Queue wait is outside that timer, and the Git helper has a separate 30-second timeout per subprocess (`committed-files.ts:7–8,25–40`). **Smallest plan change:** budget from POST acceptance, including queue wait; propagate cancellation through Git and the provider; prevent timed-out work from publishing a tour; and test a saturated queue and a late provider response against NFR-3.

**X-2 — major — Task 12: A job can fail before the handler that clears the running flag.** `jobs.ts:85–105,123–128` returns an accepted job with a `done` promise; status or attempt writes can fail before the handler is invoked. Task 12 clears its `Set` on `enqueue` rejection or in the handler’s `finally`, neither of which runs on that path. GET then reports `generating: true` indefinitely and POST keeps returning 202 without doing work. **Smallest plan change:** give each accepted attempt an owner token and handle pre-handler failure through `done`, using the same once-only finalizer. Test an enqueue that succeeds followed by a runner failure before handler entry.

**X-3 — major — Tasks 3 and 13: Clone repair can delete another job’s in-progress checkout.** `repos/service.ts:124–149` enqueues a fresh clone on every refresh. With three runner slots (`jobs.ts:61–68`), two requests can reach the same destination. Task 3 expands the destructive branch in `simple-git.ts:207–234` to a directory with `.git` but no index—the same state the first job can be in while checking out. **Smallest plan change:** serialize the health check, removal, and clone by canonical destination, recheck cancellation after acquiring the lock, and test overlapping refreshes against a partially created checkout.

**X-4 — major — Tasks 2 and 11: Zero retries does not make JSON validation strict.** OpenRouter and OpenAI both call `parseWithRepair` (`openrouter.ts:100–115`, `openai.ts:136–159`). That helper extracts fenced or embedded JSON after direct parsing fails (`structured.ts:24–47,54–75`). A response containing prose around an otherwise valid tour therefore becomes a full tour, contrary to AC-41. A test using only non-JSON text with no recoverable object will pass. **Smallest plan change:** give the tour provider path strict parsing of the entire answer, retain existing behavior for other callers, and test a valid tour object wrapped in prose or a fence.

**X-5 — major — Tasks 2 and 12: The plan limits SDK retries but does not enforce or count HTTP dispatches.** The proposed port returns `LLMProvider`, not a dispatch receipt, and the service invokes `completeStructured` once. Schema conversion happens before transport (`openrouter.ts:59–69`, `openai.ts:113–123`, `anthropic.ts:116–128`), so a call can fail with zero requests; a redirect-following transport can make more than one even with retries disabled. The proposed 429/500 tests do not distinguish these cases. **Smallest plan change:** enforce and count the single dispatch at the tour transport, disable redirect following there, and test both a pre-dispatch failure and a redirect against AC-34 and AC-46.

**X-6 — major — A-6, A-7, A-12, Tasks 2 and 12: Usage is changed or discarded before it reaches the log and page.** AC-44/46 require provider-reported values, including explicit zeroes, and `null` when not reported. A-6 collapses reported `0/0` into absence; A-12 substitutes an estimate; and Task 2 requires no usage marker for an OpenRouter response without `choices`, although the current guard merely runs *before* usage extraction (`openrouter.ts:86–107`). AC-46 also requires the response’s end time to match the log, but Task 12’s field list omits `at`. **Smallest plan change:** carry nullable reported usage separately from error classification, distinguish absent from zero, bypass estimates for this feature, and log and persist the same end timestamp. Cover those cases on both usable and unusable responses.

**X-7 — major — Tasks 5, 6 and 12: The Git snapshot is pinned, but the index reads are not.** `getIndexGraph(repoId)` carries no index revision, and symbols are fetched separately. Resync advances the clone before updating the index (`repo-intel/service.ts:143–165`); the symbol read queries current rows by path (`repo-intel/service.ts:441–454`). A resync between reads can give a tour of commit A routes, arrows or declarations from commit B. Filtering deleted paths does not catch files that exist at both commits. **Smallest plan change:** read graph facts and declaration flags from one index snapshot, carry its revision, and specify how to detect and retry a concurrent resync before any model dispatch. Keep the AC-31 gate independent of the index status name. Test two revisions with identical paths but different imports and declarations.

**X-8 — major — A-17, Tasks 7 and 10: A stale GET can stop polling after Generate.** The plan sets `generating: true` in the cache after POST, then polls only while the cached response says `generating` or `cloning`. A GET already in flight can overwrite that flag with its pre-POST `false`, leaving the page idle until reload. An already-open, idle second tab also has no way to discover the generation on this plan. The reference hook only polls on its existing state predicate (`project-context.ts:30–37`). **Smallest plan change:** cancel or supersede pre-POST reads and define how an idle open view learns of another tab’s generation. Test the response ordering and two open views, including completion within five seconds (AC-11/12, EC-7).

**X-9 — major — Tasks 6, 12 and 13: Finalization does not specify what happens when saving the result fails.** Task 12 orders “save; log; leave the set” but does not say how a failed write becomes an `internal` result with updated `last_failure` and `last_generation`. The old tour can survive while the usage record stays stale or the completion log is skipped (AC-42/44/45/46). Starting a new app over a fabricated `running` row also does not prove that a real interrupted regeneration preserves the previous record (AC-14). **Smallest plan change:** define the durable completion point and a persistence-only recovery path for a recoverable save failure, with no second model call. Test a one-shot write failure after a paid response and interrupt a real regeneration before that commit, then verify the previous tour and usage after restart.

**X-10 — major — A-4, Tasks 5 and 11: A prefix match does not establish that a TODO is in a comment.** A line beginning `// TODO` inside a JavaScript template literal satisfies A-4 but is not a comment. It can create a fictitious task and send source text to the model outside the AC-35 allowance. Task 5 tests a rejected inline case but not false positives in multiline strings. **Smallest plan change:** require comment-context detection for task signals, preserve the original line number and the 120-character cap, and test that a TODO-like string yields neither a task nor any source text in the captured request (F-12, AC-29/35).

**X-11 — major — Tasks 7 and 10, “INSIGHTS applied”: The reused resync hook can report a timeout after success.** When `updatedAt` has not loaded at the click, `resync-then-refresh.ts:34–45,57–60` takes the first value seen while running as the baseline. If that first value is already the completed update, no subsequent change is required, so the hook reaches its 120-second timeout. **Smallest plan change:** establish the baseline before dispatching resync and test starting with a cold status cache and a fast resync. This is separate from adding any new resync-failure reporting (AC-5, `ui.md:119–120`).

**X-12 — major — Task 3: The history command has no machine-readable commit framing.** `git log --no-merges --no-renames --name-only -z` NUL-terminates names but does not replace the default human-readable commit format. The task does not specify how to separate commits from paths or ensure each path is counted once per commit. The depth-one and depth-two examples can pass without proving correct F-8 touch counts. **Smallest plan change:** specify fixed commit-ID framing, NUL-delimited path parsing, and per-commit deduplication. Test misleading commit messages and unusual filenames, plus a nested-path assertion on Windows (AC-24, NFR-8).

**X-13 — major — A-15, Tasks 9 and 11: Overview directories are treated as file links.** A-15 explicitly links folders, Task 11 receives only a generic `treePaths` list, and Task 9 consumes `githubBlobUrl`. A directory can thus become a blob link that does not open the required file. The spec’s untrusted-output rule allows links only to known files (`spec.md:509`; AC-6/39). **Smallest plan change:** build `linked_paths` from regular files in the pinned commit and test a real file, a directory, and a nonexistent path together. Assert that the one resulting link targets the file at the tour commit.

**X-14 — major — Task 8: Counting rendered Markdown elements does not prove export containment.** The proposed `react-markdown` test counts headings, list items, code blocks, links and images, but not raw HTML tokens. It also treats the Mermaid fence as one block regardless of how many nodes, arrows or directives its body contains. An injected diagram statement can therefore leave every proposed count unchanged (`ui.md:139–149`, AC-49). **Smallest plan change:** assert that the parsed document has no raw HTML nodes, and compare the Mermaid body against the exact expected node and edge lines for the hostile fixture.

**X-15 — minor — Layer rule (2), Tasks 6, 12 and 13: Service construction has two owners.** The rule at `plan.md:95` reserves construction for `container.ts`; Task 13 instead says to construct the service in the plugin and does not list the container as a file to change. Task 12 also consumes a `Log` type that Task 6 does not produce. **Smallest plan change:** declare the structural logger port in Task 6, have the container construct one service per app with that logger, and leave registration and HTTP handling to the plugin.

## Checked and found sound

- Task 12’s second check-and-add has no `await` gap.
- Generation is explicitly POST-only; GET is a read path.
- Regular Git object modes exclude committed symlinks and submodules.
- Coverage uses rank membership rather than the index-state counter.
- The record reducer distinguishes a stored tour from the last attempt.
- The edited sidebar predicate no longer matches `/onboarding`.

## Could not check

- The onboarding table’s constraints and delete behavior, and the exact jobs schema; those schema files were not attached.
- The actual `wrapUntrusted`, `githubBlobUrl`, Mermaid and navigation implementations, or the claim that the removed translation keys are unused.
- SDK-level behavior, package/build commands, Windows and Postgres integration results, browser accessibility and timings, or the owner’s model-quality evaluation.