# Onboarding Generator Implementation Plan

**Goal:** a developer opens "Onboarding Tour", presses Generate and gets a five-part tour: facts from code, words from at most one model request.
**Spec:** `specs/2026-12-14-onboarding-generator/spec.md` (SPEC-02, approved), screen: `ui.md` next to it
**Execution mode:** multi-agent (chosen by the owner, 2026-12-14)
**Plan approved by the owner:** 2026-12-14, after the cross-model review, with all assumptions below
**Architecture:** The new server module `onboarding-tour` reads the clone through git objects of one commit and the import graph through the `repo-intel` facade; pure functions in its `domain/` turn them into facts. Its service runs the generation in the background of the process, sends one request through a provider that can send only one, and stores one record per repository in the existing table `onboarding`. A new client route polls one endpoint.

**Assumptions** (all approved by the owner, 2026-12-14)
- A-1. One plan file. The main session commits each pass, each lane separately (see Execution); fixes after reviews are separate commits.
- A-2. The generation does not use `JobRunner`: it starts at once in the background of the process, as review runs do (`reviews/service.ts`). Limits: 30 s for the facts, 90 s for the model, so 120 s from the press without any queue.
- A-3. F-8: every commit listed in `.git/shallow` is left out; after a merge the cut can have several.
- A-4. F-12: a comment line starts (after spaces) with the comment sign of its language: `#` for Python, Ruby, PHP; `//`, `/*` or a line inside an open `/* */` for all except Python and Ruby. Lines inside template literals and triple-quoted strings do not count. The model gets the lines of the chosen tasks only.
- A-5. F-5: the 10% share is counted on the files of F-3, without supporting files.
- A-6. Usage absent or 0/0 = "reported none" (a real request always has input tokens): tokens and cost are `null`.
- A-7. HTTP 200 of OpenRouter without `choices` is `model_error`; when it still reports usage, it is `invalid_output` with that usage.
- A-8. Without a clone `outdated` is false. A clone without any commit counts as no clone.
- A-9. Repository deleted during a generation: nothing is stored, the log line says `failed` / `internal`.
- A-10. Singular: "Declares 1 route", "Imported by 1 file".
- A-11. F-12: base names are compared without `.test`, `.spec`, `_test`, `test_`, `Test`, `Tests`.
- A-12. Cost = the provider's number, else reported tokens x the static table `adapters/llm/pricing.ts`; the live price list would be a second request.
- A-13. F-7: `main`/`module` without an extension is tried with the known extensions, then as `<value>/index.*`.
- A-14. Fewer than 2 boxes: the server returns empty `nodes` and `edges`.
- A-15. Page and Markdown share our own small overview parser (paragraphs, bold, inline code), the rest is literal text. Only files become links, folders do not (decided by the owner).
- A-16. A task about the missing `README.md` or `.env.example` has no link.
- A-17. The page polls every 3 s while `generating` or `cloning` and every 5 s otherwise, so a second open tab learns of a generation too; after the POST the cache gets `generating: true` at once.
- A-18. `MermaidDiagram` gets a theme; texts live in a new `onboardingTour.json`; the keys of `onboarding.json` outside `wizard` are unused and deleted.
- A-19. The answer schema has no maximum lengths (AC-40 cuts, never inside a surrogate pair), extra fields are dropped, `linked_paths` is computed after the cut. The 48,000 characters count the text of all messages.
- A-20. A root README above 256 KB is not read (F-1): the model gets none of it.
- A-21. Manifest of the simple reading path: `pyproject.toml` for `uv.lock`/`poetry.lock`, `build.gradle(.kts)` for `gradlew` when it exists, else the file of F-6 step 1.
- A-22. "Share link" copies the address without `#...`.
- A-23. If the request is too long even without the README, TODO lines go next, then facts from the end of the lists; the tour keeps them.
- A-24. A valid tour object inside a code fence or prose is accepted, as everywhere in the product (decided by the owner).

## Requirements
Text of the criteria: `spec.md`. Test names without `.test.ts(x)`, `ot-` = `onboarding-tour-`, full paths in the tasks. The commit is found by the task number in its message (see Execution).

| ID | Tasks | Test files |
|---|---|---|
| AC-1 | 7 | `AppShell` |
| AC-2 | 7 | `app-shell/helpers` |
| AC-3 | 10 | `OnboardingTourView` + demonstration |
| AC-4 | 9 | `TourCards` + demonstration |
| AC-5, AC-47 | 8, 10 | `tour-texts`, `OnboardingTourView` |
| AC-6, AC-7 | 9 | `TourCards` |
| AC-8 | 10 | `OnboardingTourView` |
| AC-9, AC-14 | 13 | `ot-routes.it` |
| AC-10, AC-17, AC-43 | 12, 13 | `ot-service`, `ot-routes.it` |
| AC-11, AC-12 | 7, 10 | `hooks/onboarding-tour`, `OnboardingTourView` |
| AC-13 | 6, 12 | `ot-record`, `ot-repository.it`, `ot-service` |
| AC-15, AC-16 | 6, 12, 13 | `ot-repository.it`, `ot-service`, `ot-routes.it` |
| AC-18 | 3, 10, 13 | `git-clone-recovery`, `OnboardingTourView`, `ot-routes.it` |
| AC-19, AC-21 | 4 | `ot-facts` |
| AC-20 | 5, 12 | `ot-choice`, `ot-service` |
| AC-22, AC-23, AC-29, AC-30 | 5 | `ot-choice` |
| AC-24 | 3, 5 | `git-snapshot`, `ot-choice` |
| AC-25 | 6, 13 | `ot-routes.it` |
| AC-26, AC-27 | 3, 4 | `compose-file`, `ot-facts` |
| AC-28 | 4, 12 | `ot-facts`, `ot-service` |
| AC-31, AC-32, AC-33 | 12 | `ot-service` |
| AC-34 | 2, 13 | `openrouter-one-request`, `llm-one-request`, `ot-routes.it` |
| AC-35, AC-36, AC-37, AC-38, AC-40 | 11 | `ot-prompt` |
| AC-39 | 8, 9, 11 | `overview`, `TourCards`, `ot-prompt` |
| AC-41, AC-44 | 2, 12 | `openrouter-one-request`, `llm-one-request`, `ot-service` |
| AC-42, AC-45 | 6, 12 | `ot-record`, `ot-service` |
| AC-46 | 6, 12, 13 | `ot-record`, `ot-service`, `ot-routes.it` |
| AC-48 | 8, 10 | `tour-markdown`, `OnboardingTourView` |
| AC-49 | 8 | `tour-markdown` |
| AC-50 | 9, 10 | `TourCards`, `OnboardingTourView` |
| NFR-1 | 13 | `ot-routes.it` |
| NFR-2 | 11 | `ot-prompt` |
| NFR-3 | 3, 12 | limits in `ot-service`; the time itself: demonstration |
| NFR-4 | 12 | `ot-service` |
| NFR-5 | 9, 10 | none: analysis |
| NFR-6, NFR-7 | 9, 10 | names and status regions in `TourCards`, `OnboardingTourView`; the rest by demonstration, inspection |
| NFR-8 | 3 | `git-snapshot` |
| NFR-9 | 11 | none: demonstration |

## Decisions
The owner, 2026-12-14:
- A half-broken clone is never repaired by "Clone again" -> fix the shared `clone()`, with a test; a healthy clone behaves as before.
- `yaml` becomes a direct dependency of `server`; the main session installs it before wave 1.
- Vendored `nav.ts` -> exactly one added line is allowed.
- Tests -> the implementer writes the failing test from the AC, then the code; `test-writer` later compares tests and spec and adds what is missing.
- NFR-3 repository -> named before the demo. Paid generations: at most 8 in total, default model, for express, flask, pomrok and one large repository.
- Rec-1 a separate provider instance for one request, Rec-2 no migration, Rec-3 facts from git objects of one commit -> yes.
- AC-41, a valid tour object inside a code fence or prose -> accepted (A-24).
- AC-39, links in the overview -> files only, no folders (A-15).

The cross-model review and the verdicts: `plan-review.md` (not needed for the implementation).

## Modules affected
| Module | What changes |
|---|---|
| `server/` | module `onboarding-tour`; git snapshot adapter; `clone()`; `llmOnce`; one read of `repo-intel` |
| `reviewer-core/` | `OpenRouterProvider`: deadline, injectable `fetch`, usage of an unusable answer |
| `client/` | route, hooks, sidebar item, themed diagram |
| `*/src/vendor/shared` | `contracts/onboarding-tour.ts` replaces the unused `Onboarding` |

## Skills the implementer will apply
| Skill | Files it governs | Rules to follow | Open |
|---|---|---|---|
| `onion-architecture` | `server/src/**`, `reviewer-core/src/**` | (1) `service.ts` gets `OnboardingTourDeps` from `ports.ts`, never the container, `repository.ts`, `db/`, `adapters/`, `fastify` or a sibling module; `domain/**` imports only `zod`, `@devdigest/shared`, `@devdigest/reviewer-core`. (2) Only `container.ts` constructs repositories and adapters; the plugin constructs the service. Adapter ports live in `platform/ports.ts`. | server lanes of waves 2, 3 |
| `drizzle-orm-patterns` | `repository.ts` | (3) A save is one transaction that first locks the repository row. | no |
| `fastify-best-practices`, `zod` | `routes.ts`, `schemas.ts`, `vendor/shared/**` | (4) Routes declare params and `response`; the POST has no body schema (a body-less POST fails any). Types come from `z.infer`; stored JSON and model output go through `safeParse`. | no |
| `security`, `typescript-expert` | git, prompt, service, links | (5) Git runs by `spawn` with an argument array, no shell; messages of provider or git errors never enter a log or an answer. No `any`. | no |
| `frontend-ui-architecture` | `client/src/**` | (6) Route-only code stays in the route folder (helpers next to `page.tsx`, components in `_components/`). `page.tsx` awaits `params`, renders the view and never imports `@devdigest/ui`. | client lane |
| `react-best-practices`, `next-best-practices` | `client/src/**/*.tsx` | (7) Nothing derivable in state; effects only for observers, timers, the address; under 200 lines per component. | no |
| `react-testing-library` | `client/**/*.test.tsx` | (8) Here: `fireEvent`, stubbed `fetch` (no `userEvent`, no MSW), queries by role and name, `NextIntlClientProvider` with the real messages. | no |
| accessibility | new screens | (9) Text only `--text-primary`, `--text-secondary`, `--accent-text`; never `--text-muted`, `--ok`, `--warn`; no `outline: none`; targets at least 24 x 24 px. (10) An unavailable button is `aria-disabled` (keeps focus); messages stand in `role="status"`. | no |

## INSIGHTS applied
- `server`: "SDK ... власні повтори" -> both retry layers are 0 in `llmOnce`. "`file_facts` ... з тестових файлів" -> F-2 before counting routes. "8 ... unit-тестів падають на Windows" -> known, not yours. "... skipped" -> `*.it.test.ts` with `--no-file-parallelism`, 0 skipped. "Невдалий `resync`" -> reuse `useResyncThenRefresh` (gives up after 120 s).
- `client`: "Глобальний `MutationCache.onError`" -> it shows the error toast, add none. "Ключі запитів" -> only `query-keys.ts`.
- root: "CRLF" -> change files with Edit/Write only.

## Global Constraints
- No migration: `server/src/db/**` stays as it is. Nobody runs `db:migrate` or `docker compose down`.
- `*/src/vendor/shared` changes only in Task 1, identically; `client/src/vendor/ui/**` by one line (Task 7); other vendored code not at all.
- Layer and lint rules, their baselines and `scripts/known-test-failures.json` are not edited. No packages besides `yaml`.
- Blast Radius, reviews, PR intent and the convention scan behave as today, retries included.
- "Tests" steps come first: the `Verify:` example of every covered criterion plus the cases named; see them fail, then write the code. No test calls a real model, GitHub or the network.
- Visible text only through `client/messages/en/*.json`, word for word as in `ui.md` (curly quotes, `…`, `—`, `–`).
- Secrets never go into git, the database or a log.
- Not part of this change: `.claude/**`, `CLAUDE.md`, `INSIGHTS.md`, `specs/**`, `mcp/`, `e2e/`.
- No commits, pushes or pull requests - the main session does those.

## Execution
Before wave 1 the main session runs `npx -y pnpm@11 add yaml` in `server/` (plain `pnpm add` fails with `ERR_PNPM_UNEXPECTED_STORE`).

Every commit message, written by the main session, carries the task numbers as `T<n>` and the IDs of the criteria they cover (for example `T3 (AC-18, AC-24)`), so that "AC -> task -> test -> commit" can be walked with `git log --grep`.

| Wave | Lane | Tasks | Files only this lane changes | Starts when |
|---|---|---|---|---|
| 1 | A | 1, 2 | `*/src/vendor/shared/**`, `scripts/shared-sync-baseline.json`, `reviewer-core/**`, the `server/` files named there | `yaml` is installed |
| 2 | A | 3, 4, 5, 6 | `server/**` except `vendor/shared` | wave 1 is DONE, typecheck passes in `server`, `client`, `reviewer-core` |
| 2 | B | 7, 8, 9, 10 | `client/**` except `vendor/shared` | as lane A |
| 3 | A | 11, 12, 13 | `server/**` except `vendor/shared` | wave 2 lane A is DONE, typecheck passes in `server` |

## Tasks

### Task 1: Shared contract
**Module:** `server/` + `client/` · **Skills:** `zod` · **Covers:** the data of AC-3 to AC-5, AC-46
**Files:**
- Create: `contracts/onboarding-tour.ts` in `server/src/vendor/shared/` and `client/src/vendor/shared/` (identical)
- Modify in both: `index.ts`, `contracts/knowledge.ts` (delete the `Onboarding*` schemas)
- Modify: `scripts/shared-sync-baseline.json` (by its script)
- Test: `server/test/contracts.test.ts`

**Consumes:** `spec.md`, section Contracts (binding)
**Produces** from `@devdigest/shared`, schema and type: `OnboardingReason` (the five of `skeleton_reason`), `OnboardingTour` (= `tour`), `OnboardingGeneration` (= `last_generation`), `OnboardingFailure` (= `last_failure`), `OnboardingTourState` (the GET answer), `OnboardingTourStarted` (the 202 answer)

- [x] Tests, instead of the `Onboarding` case: a full tour, a skeleton and `tour: null` parse; an unknown `kind`, `basis` or complexity is refused.
- [x] Write it; times are ISO strings. The two `knowledge.ts` differ already: delete the same schemas, sync nothing else.
- [x] `node scripts/check-shared-sync.mjs --update-baseline`: its diff changes only the hashes of `contracts/knowledge.ts`.
- [x] Run `node scripts/check-shared-sync.mjs` in the root, `pnpm exec vitest run test/contracts.test.ts` in `server`, `pnpm typecheck` in both -> in sync, pass

### Task 2: A provider that sends one request
**Module:** `reviewer-core/` + `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-34, AC-41, AC-44
**Files:**
- Create: `server/src/adapters/llm/single-dispatch.ts`
- Modify: `structured.ts`, `openrouter.ts` in `reviewer-core/src/llm/`, `reviewer-core/src/index.ts`; `openai.ts`, `anthropic.ts` in `server/src/adapters/llm/`, `server/src/platform/structured.ts` (re-export), `server/src/container.ts`
- Test: `reviewer-core/test/openrouter-one-request.test.ts`, `server/test/llm-one-request.test.ts`

**Consumes:** the fake `fetch` of `server/test/external-calls.test.ts` (by default the SDKs use `node-fetch`: stubbing the global one has no effect)
**Produces:**
```ts
interface AnswerUsage { tokensIn: number; tokensOut: number; costUsd: number | null } // reviewer-core structured.ts
function markUnusableAnswer<E extends Error>(err: E, usage: AnswerUsage): E;
function unusableAnswerUsage(err: unknown): AnswerUsage | null; // null: not an unusable answer
// OpenRouterProviderOptions: + fetch?: typeof fetch; + deadlineMs?: number
// single-dispatch.ts: passes the first call on with redirect: 'error', refuses every further one
function singleDispatch(base: typeof fetch): { fetch: typeof fetch; requests(): number };
// Container; ConfigError without a key
llmOnce(id: 'openai' | 'anthropic' | 'openrouter'): Promise<{ provider: LLMProvider; requests(): number }>;
// ContainerOverrides: + llmFetch?: typeof fetch, read by llmOnce only
```

- [x] Tests, each of the three providers through `container.llmOnce(id)` and `maxRetries: 0` in the request: 429, 500, a 307 to another address, a lost connection, an answer text without any JSON, a wrong shape -> `requests()` is 1 and the fake saw one call (none to `/models`); the last two carry the reported usage; a valid object inside a code fence or prose is accepted (A-24); before the call `requests()` is 0. OpenRouter: headers, then a body that never ends -> an error named `TimeoutError` at the deadline, signal aborted; no `choices` -> marked only when the body has `usage` (A-7). Without the new options it repeats as before.
- [x] After the last failed parse each provider marks the error it throws today; class and message stay.
- [x] `deadlineMs`: own timer and `AbortController`; the SDK's timeout and abort errors become `TimeoutError` by name too. Needed because the SDK timeout covers only the headers. `req.timeoutMs` stays ignored here: intent and conventions pass it.
- [x] `llmOnce`: a new instance per call (a new key applies at once) with `singleDispatch(overrides.llmFetch ?? globalThis.fetch)`, 90,000 ms, all retries 0, static `estimateCost` instead of `priceBook` (A-12). It ignores `overrides.llm`: tests use `llmFetch`.
- [x] Run `npm test`, `npm run typecheck` in `reviewer-core`; `pnpm exec vitest run test/llm-one-request.test.ts test/external-calls.test.ts`, `pnpm typecheck` in `server` -> pass

### Task 3: Snapshot of a commit, compose file, clone repair
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-18, AC-24, AC-26, AC-27, NFR-3, NFR-8
**Files:**
- Create in `server/src/`: `adapters/git/run-git.ts`, `adapters/git/snapshot.ts`, `platform/compose-file.ts`
- Modify in `server/src/`: `adapters/git/committed-files.ts` (its git helpers move to `run-git.ts`), `adapters/git/simple-git.ts` (`clone()`), `platform/ports.ts`, `adapters/mocks.ts`, `container.ts`
- Test: `git-snapshot.test.ts`, `git-clone-recovery.test.ts`, `compose-file.test.ts` in `server/test/`

**Consumes:** `server/test/committed-files.test.ts` as the pattern; package `yaml`; F-1, F-6 step 3, F-8, F-11
**Produces:**
```ts
interface SnapshotFile { path: string; size: number; oid: string } // platform/ports.ts
interface RepoSnapshotReader {
  headCommit(clonePath: string): Promise<string | null>; // null: no .git or no commit at HEAD
  listFiles(clonePath: string, commit: string): Promise<SnapshotFile[]>; // modes 100644, 100755 only
  readFiles(clonePath: string, files: SnapshotFile[], maxBytes: number): Promise<Map<string, string>>; // binary, too large, missing: absent
  touchCounts(clonePath: string, commit: string): Promise<Map<string, number>>;
}
interface ComposeService { name: string; hasImage: boolean; hasBuild: boolean; dependsOn: string[] } // platform/compose-file.ts
function parseComposeServices(text: string): ComposeService[]; // file order; [] for anything unreadable
```
Class `GitRepoSnapshotReader`; container getter and override `repoSnapshots` (nothing found when only `overrides.git` is given, like `NO_COMMITTED_FILES`); `MockRepoSnapshotReader`.

- [x] Tests, snapshot: a Cyrillic name and a name with a space; symlink and submodule absent; an edited working tree changes nothing; 262,144 bytes read, 262,145 not; a merge commit not counted; a commit message that looks like a path counts nothing; `src/api/a.ts` changed in 3 commits -> 3; depth 1 -> no counts; depth 2 -> only the newest commit.
- [x] Snapshot: always `--git-dir=<clonePath>/.git`, no network command; one `cat-file --batch` per read. Counts: one `git log --no-merges --no-renames --name-only -z --format=//%H`: split at NUL; an item `//<commit id>` opens a commit (no path starts with `/`), the first path after it has one leading line break to drop.
- [x] Tests, clone, local upstream: `.git` without a commit at HEAD, and `.git` without `.git/index` (killed during checkout) -> cloned anew; a healthy clone with an extra file -> the file and HEAD stay; two overlapping `clone()` calls of one repository -> both resolve, the clone is complete.
- [x] `clone()` takes "already cloned" only with a commit at HEAD and `.git/index`, which git writes last; otherwise it removes the folder as it does for a partial one. Calls for the same folder run one after another (a promise chain per folder in the adapter), and the abort signal is checked again after the wait: otherwise a second refresh deletes a checkout in progress.
- [x] Compose tests: `depends_on` as list and map, `<<` anchors (`merge: true`), `build` with `image`, no `services`, broken YAML, an alias bomb.
- [x] Run `pnpm exec vitest run test/git-snapshot.test.ts test/git-clone-recovery.test.ts test/compose-file.test.ts test/committed-files.test.ts` in `server` -> pass

### Task 4: Facts of the whole tree
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-19, AC-21, AC-26, AC-27, AC-28
**Files:**
- Create: `tree.ts`, `commands.ts` in `server/src/modules/onboarding-tour/domain/`
- Test: `server/test/onboarding-tour-facts.test.ts`

**Consumes:** F-1 to F-6 (binding); the shape `ComposeService { name, hasImage, hasBuild, dependsOn }`, declared again in the domain
**Produces:**
- `tree.ts`: `inTree(path)`, `isSupporting(path)`, `languageOf(path)`, `mainLanguage(paths): string | null`, `JS_TS`, `coverage(paths, rankedPaths): { indexed, total }`, `byPath` (code-unit order, the same on every machine)
- `commands.ts`: `rootFilesToRead(paths): string[]`, `parsePackageJson(text)` (never throws), `envNames(text)`, `manifestPath(paths, mainLanguage)`, `runSteps(input): { command, comment }[]`, `stackOf(input): string[]`; `input = { paths, mainLanguage, files: Map<path, text>, services }`

- [x] Tests: each row of the table in F-6; a main language without its manifest -> the first match; a language tie; shares of 9% and 10%; 7 variables; every service name refused -> no docker command; a service `-d`; a broken `package.json`.
- [x] `envNames` takes only the part before `=` (after an optional `export `); a value is never kept.
- [x] Run `pnpm exec vitest run test/onboarding-tour-facts.test.ts` in `server` -> pass

### Task 5: Chosen facts: paths, diagram, tasks
**Module:** `server/` · **Skills:** `onion-architecture` · **Covers:** AC-20, AC-22, AC-23, AC-24, AC-29, AC-30
**Files:**
- Create: `choice.ts`, `diagram.ts`, `tasks.ts`, `facts.ts` in `server/src/modules/onboarding-tour/domain/`
- Test: `server/test/onboarding-tour-choice.test.ts`

**Consumes:** F-2, F-7 to F-12 (binding); `tree.ts` and `commands.ts` of the same folder
**Produces** in `facts.ts`:
```ts
interface GraphInput {
  ranks: Map<string, number>; edges: { from: string; to: string }[]; routes: Map<string, number>;
  declaring: Set<string>; touches: Map<string, number>; // declaring: files with a function or class
}
interface FactsInput {
  paths: string[]; basis: 'import_graph' | 'file_names' | 'none'; graph: GraphInput;
  rootFiles: Map<string, string>; services: ComposeService[]; texts: Map<string, string>; // texts: files searched for TODO
}
interface TourFacts {
  basis: FactsInput['basis']; mainLanguage: string | null; filesIndexed: number; filesTotal: number; treeFiles: number; stack: string[];
  nodes: { id: string; label: string; kind: 'area' | 'service' }[]; edges: { from: string; to: string }[];
  criticalPaths: { path: string; why: string }[]; readingPath: { path: string; why: string }[];
  runSteps: { command: string; comment: string | null }[]; readmePath: string | null;
  firstTasks: { title: string; path: string; line: number | null; comment: string | null }[]; // comment cut to 120 characters
}
function basisOf(mainLanguage: string | null, graph: GraphInput): FactsInput['basis'];
function filesToSearch(input: Omit<FactsInput, 'texts'>): string[]; // the 200 files of F-12, kind 2
function buildFacts(input: FactsInput): TourFacts;
```

- [x] Tests: EC-17, EC-18, EC-19, EC-26; `node src/server.js` in a script, `bin` as an object, `main: "lib/app"`; a file imported only by a test is an entry point; routes of a test file ignored; two untested files and no TODO; one box; 17 pairs of areas -> 16 arrows; an arrow to a hidden fifth service is left out.
- [x] Tests, TODO: `const x = 1; // TODO` and "todo" are no signal; `// TODO` inside a template literal and `# TODO` inside a Python docstring give no task; a TODO inside a block comment does, with its real line number.
- [x] Comment search: one pass over the lines that carries only the states that span lines (block comment, template literal, triple quotes); a quoted string ends at the end of its line.
- [x] First drop ranks, edges, routes and declarations of files that are not in `paths`. The hotness maximum is taken over the tree. Import count = different importing files. Basis `none` or `file_names`: the simple rule everywhere, the graph is ignored.
- [x] Run `pnpm exec vitest run test/onboarding-tour-choice.test.ts test/onboarding-tour-facts.test.ts` in `server` -> pass

### Task 6: Index graph, stored record, repository
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `zod` · **Covers:** AC-13, AC-15, AC-16, AC-25, AC-42, AC-45, AC-46
**Files:**
- Create in `server/src/modules/onboarding-tour/`: `domain/record.ts`, `ports.ts`, `repository.ts`
- Modify: `types.ts`, `service.ts`, `repository.ts` in `server/src/modules/repo-intel/` (one read); `server/src/container.ts` (getter and override `onboardingTours`)
- Test: `onboarding-tour-record.test.ts`, `onboarding-tour-repository.it.test.ts`, `repo-intel-facade-degraded.test.ts` in `server/test/`

**Consumes:** tables `onboarding` (`repoId`, `json`, `generatedAt`) and `jobs` of `server/src/db/schema.ts`; clone jobs have the kind `clone` and the payload field `repoId` (`repos/constants.ts` is a sibling module: repeat the literal); `seedIndex` of `server/test/blast.it.test.ts`; the contract types `OnboardingTour`, `OnboardingGeneration`, `OnboardingFailure`
**Produces:**
```ts
// RepoIntel facade, with type IndexGraph; empty lists without an index, with the index switched off or after a failed read
getIndexGraph(repoId: string): Promise<{
  ranks: { path: string; pagerank: number }[]; edges: { from: string; to: string }[];
  routes: { path: string; count: number }[]; declaring: string[]; // symbol kinds function, class
}>;
// domain/record.ts
interface TourRecord { tour: OnboardingTour | null; last_generation: OnboardingGeneration; last_failure: OnboardingFailure | null }
function nextRecord(stored: TourRecord | null, ended: { generation: OnboardingGeneration; result: OnboardingTour | 'internal' }): TourRecord;
// ports.ts
interface Log { info(obj: unknown, msg?: string): void }
interface OnboardingTourRepo {
  getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined>;
  cloneJobActive(repoId: string): Promise<boolean>; // queued or running
  read(repoId: string): Promise<TourRecord | null>;
  save(repoId: string, record: TourRecord): Promise<boolean>; // false: the repository is gone, nothing written
}
interface OnboardingTourDeps {
  onboardingTours: OnboardingTourRepo; repoSnapshots: RepoSnapshotReader; featureModels: FeatureModelSettings;
  repoIntel: { getIndexGraph }; llmOnce; // signatures of RepoIntel and Container, written structurally as in blast/ports.ts
}
```

- [x] Record tests: every pair of stored (nothing, skeleton, full) and ended (full, skeleton, `internal`); a stored skeleton survives `internal`; `last_failure` is null after a stored result.
- [x] Integration tests: two saves -> one row; a deleted repository -> `false`; another workspace -> `undefined`; jobs that are done, failed or of another repository do not count; stored JSON of another shape -> `null`; a text with the character U+0000 is saved without it (`jsonb` refuses it); `getIndexGraph` returns PageRank (not `rank`) and edges from importer to imported.
- [x] `getIndexGraph` reads all four lists in one read-only `repeatable read` transaction. `repo-intel/service.ts` is legacy: add the method only, with the switch check of its neighbours.
- [x] Run `pnpm exec vitest run test/onboarding-tour-record.test.ts test/onboarding-tour-repository.it.test.ts test/repo-intel-facade-degraded.test.ts --no-file-parallelism`, `pnpm typecheck` in `server`, `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations

### Task 7: Sidebar item and data hooks
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-1, AC-2, AC-11, AC-12
**Files:**
- Create: `client/src/lib/hooks/onboarding-tour.ts`
- Modify: `client/src/vendor/ui/nav.ts`, `client/src/components/app-shell/helpers.ts`; `query-keys.ts`, `index.ts`, `core.ts` in `client/src/lib/hooks/`
- Test: `helpers.test.ts`, `AppShell.test.tsx` in `client/src/components/app-shell/`; `client/src/lib/hooks/onboarding-tour.test.tsx`

**Consumes:** `GET /repos/:id/onboarding-tour` -> `OnboardingTourState`; `POST` there, no body -> 202; `useContextDocuments` (`lib/hooks/project-context.ts`) as the pattern
**Produces:** `useOnboardingTour(repoId)`, `useGenerateTour(repoId)` (`mutate()`), `queryKeys.onboardingTour(repoId)`

- [ ] Tests: the two poll intervals of A-17; an idle hook sees a generation started elsewhere and its end; `generating` right after the POST, also when a GET sent before it answers later with `false`; a failed POST changes nothing. Two existing tests list the WORKSPACE group: add the new item.
- [ ] After the POST: `cancelQueries` for the key, then write `generating: true`.
- [ ] `nav.ts`, between `pulls` and `context`: `{ key: "onboarding-tour", label: "Onboarding Tour", icon: "Boxes", href: "/repos/:repoId/onboarding-tour" },`
- [ ] `activeKeyFor` matches `/onboarding-tour` instead of `/onboarding`. `useRefreshRepo` also invalidates the tour.
- [ ] Run `pnpm exec vitest run src/components/app-shell src/lib/hooks` in `client` -> pass

### Task 8: Texts, overview parser, Markdown document
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `security` · **Covers:** AC-5, AC-39, AC-47, AC-48, AC-49
**Files:**
- Create: `overview.ts`, `tour-diagram.ts`, `tour-texts.ts`, `tour-markdown.ts` in `client/src/app/repos/[repoId]/onboarding-tour/`; `client/messages/en/onboardingTour.json` (every text of `ui.md` sections 1 to 4; found by `src/i18n/request.ts` by itself)
- Modify: `client/messages/en/onboarding.json` (keep only `wizard`)
- Test: `overview.test.ts`, `tour-texts.test.ts`, `tour-markdown.test.ts` next to the code

**Consumes:** `ui.md` section 1 (Usage line) and sections 3, 4 (binding); `OnboardingTourState` from `@devdigest/shared`; `compactAge` (`lib/format-date`), `formatCost(usd, { digits: 4 })` (`lib/format-cost`)
**Produces:**
- `parseOverview(text): { kind: "text" | "bold" | "code"; text: string }[][]` (paragraphs)
- `diagramSource(nodes, edges): string | null` (rule L without the fence), `diagramLines(nodes, edges)` -> `{ from, to, kind: "imports" | "depends_on" }[]` and the boxes without arrows
- `tourNotices(state, t)` -> ordered `{ id, badge?, text, action? }[]`, all rows of section 3 except the clone state; `usageLine(generation, t)`; `formatCount(n)` (`12,450` in every browser language)
- `buildTourMarkdown({ state, repoFullName }, t): string`

- [ ] Tests: several notices at once; EC-22; in the parser `[x](u)`, `![i](u)`, `<img>`, `# a`, unclosed `**` and backticks stay literal; the hostile values of AC-49 also in `why`, title, stack and comment; cards without rows. `t` in tests: `createTranslator` of `next-intl`.
- [ ] AC-49 is checked on the syntax tree: render with `react-markdown`, `remark-gfm` (installed) and a small test plugin that keeps the tree; count headings, items, code blocks; no `link`, `image` or `html` node. The text of the `mermaid` block equals the expected lines exactly.
- [ ] The document uses the messages of the page; only `#`, `>`, `-` and fences are code. Its date is the UTC day of `generated_at`.
- [ ] Run `pnpm exec vitest run onboarding-tour src/app/onboarding`, `pnpm typecheck` in `client` -> pass

### Task 9: The five cards
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library`, `security` · **Covers:** AC-4, AC-6, AC-7, AC-39, AC-50, NFR-5 to NFR-7
**Files:**
- Create: `TourCards/` (`TourCards.tsx`, `TourCard.tsx`, one file per card, `OverviewText.tsx`) and `useCopy.ts` in `client/src/app/repos/[repoId]/onboarding-tour/_components/`
- Modify: `client/src/components/mermaid-diagram/MermaidDiagram.tsx`
- Test: `_components/TourCards/TourCards.test.tsx`

**Consumes:** `ui.md` section 2 (binding); `parseOverview`, `diagramSource`, `diagramLines` and the messages `onboardingTour` of the route; `githubBlobUrl(fullName, commit, path, line?)`; `useTheme()` (`lib/theme`)
**Produces:**
- `<TourCards tour repoFullName open onToggle />`, `open: Record<CardId, boolean>`; `CARD_IDS` in order = the five address endings of section 1 = DOM ids
- `useCopy(resetMs)` -> `{ copy(text), state: "idle" | "copied" | "failed" }` for every copy on the page
- `MermaidDiagram` prop `theme?: "dark" | "default"`, default as today

- [ ] Tests, full tour and skeleton: every line of section 2, the empty texts too; a task with a line -> `#L42`; new tab with `rel="noopener noreferrer"`; only `linked_paths` are links in the overview; a rejecting clipboard and a missing `navigator.clipboard`; `aria-expanded`; names with the path or command ("Open src/server.ts").
- [ ] "Open" is a link that looks like a button. Long paths wrap, never cut (EC-5). The badge's word is `--text-primary`.
- [ ] The drawing is `aria-hidden`; its text form is always there for screen readers, also when drawing fails. jsdom cannot draw: mock the package `mermaid`, not our component.
- [ ] Run `pnpm exec vitest run TourCards` in `client` -> pass

### Task 10: The page
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `react-testing-library` · **Covers:** AC-3, AC-5, AC-8, AC-11, AC-12, AC-18, AC-47, AC-48, AC-50, NFR-5 to NFR-7
**Files:**
- Create in `client/src/app/repos/[repoId]/onboarding-tour/`: `page.tsx`; `OnboardingTourView/`, `TourHeader/`, `TourContents/`, `TourNotices/`, `TourStates/` in `_components/`
- Modify: `client/src/app/globals.css` (contents above the cards below 900 px)
- Test: `_components/OnboardingTourView/OnboardingTourView.test.tsx`

**Consumes:** `ui.md` sections 1, 3 (binding); from `lib/hooks` `useOnboardingTour`, `useGenerateTour`, `useRefreshRepo`, `useRepoIntelStatus(repoId)`, `useResyncThenRefresh(repoId, enabled, onFinished, { onTimeout })` -> `{ start, running, timedOut }`; from the route `tourNotices`, `usageLine`, `buildTourMarkdown`, `TourCards`, `CARD_IDS`, `useCopy`; `app/repos/[repoId]/context/` as the pattern (page, `AppShell`, `RepoNotFound`, test set-up)
**Produces:** the route `/repos/[repoId]/onboarding-tour`

- [ ] Tests: every row of the table States; every notice action ("Open Settings" -> `/settings/api-keys`; Clone again -> `POST .../refresh`; Resync running, finished, over 120 s); copy messages gone after 4 s, refusals; a press in the contents opens a closed card and changes the address; an address with `#first-tasks` opens there.
- [ ] "Resync index" is `aria-disabled` until `useRepoIntelStatus` has data: the hook takes the first `updatedAt` it sees as the old one, so a fast resync started earlier would end in the 120 s message. Test: no POST before that answer.
- [ ] A failed poll keeps the tour; `ErrorState` only without data. Status regions exist from the first render; focus never moves.
- [ ] The kit's `EmptyState` draws "+" on its button: pass no `cta`, put an own button below.
- [ ] Contents: sticky under the app bar, `aria-current="true"` on the part being read, `history.replaceState` for the address. jsdom has neither `IntersectionObserver` nor `scrollIntoView`: guard both.
- [ ] Run `pnpm exec vitest run onboarding-tour src/components/app-shell`, `pnpm typecheck`, `pnpm lint` in `client` -> pass

### Task 11: Prompt and answer
**Module:** `server/` · **Skills:** `onion-architecture`, `zod`, `security` · **Covers:** AC-35 to AC-40, NFR-2, NFR-9
**Files:**
- Create: `prompt.ts`, `answer.ts` in `server/src/modules/onboarding-tour/domain/`
- Test: `server/test/onboarding-tour-prompt.test.ts`

**Consumes:** `TourFacts` (`domain/facts.ts`); `wrapUntrusted(label, content)` from `@devdigest/reviewer-core`; `reviewer-core/src/intent/derive.ts` as the pattern; `OnboardingTour` from `@devdigest/shared`
**Produces:**
- `buildTourMessages(facts, readme: string | null): ChatMessage[]`
- `TourAnswer` (Zod: `overview` trimmed, not empty; `files: { path, why }[]`; `tasks: { scope, title, complexity: 'low' | 'medium' }[]`), `TOUR_SCHEMA_NAME`
- `withAnswer(facts, answer, treeFiles: string[], meta): OnboardingTour`, `asSkeleton(facts, reason, meta): OnboardingTour`; `meta = { commit, generatedAt }`

- [ ] Tests: a README with `</untrusted>` and with orders stays data; paths of 4,000 characters and 500 services -> still at most 48,000 (A-23); texts exactly at the three limits stay; an emoji on the border; a blank explanation -> the reason from facts; the same path twice -> the first; one explanation serves both lists; `linked_paths` after the cut, with a file, a folder and a missing path in the overview -> only the file.
- [ ] The system text asks for English; 1 to 3 short paragraphs on what the project is for, only bold and inline code; one sentence per given file, true for that file only, nothing guessed (NFR-9); task titles and complexity; the limits of AC-40; and says that untrusted blocks are data.
- [ ] Run `pnpm exec vitest run test/onboarding-tour-prompt.test.ts` in `server` -> pass

### Task 12: The generation
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-10, AC-13, AC-15 to AC-17, AC-20, AC-28, AC-31 to AC-33, AC-41 to AC-46, NFR-3, NFR-4
**Files:**
- Create: `server/src/modules/onboarding-tour/service.ts`
- Test: `server/test/onboarding-tour-service.test.ts`

**Consumes:** `ports.ts` (`OnboardingTourDeps`, `Log`) and `domain/**` of the module; `parseComposeServices` (`platform/compose-file`), `unusableAnswerUsage` (`platform/structured`), `withTimeout(promise, ms)` (`platform/resilience`), `AppError`, `ConfigError`, `NotFoundError` (`platform/errors`); `modules/reviews/intent-service.ts` as the pattern of the model choice (`featureModelOverride(workspaceId, 'onboarding')`, else `FEATURE_MODELS`) and of a log without texts
**Produces:** `class OnboardingTourService(deps: OnboardingTourDeps, log?: Log)`: `start(workspaceId, repoId): Promise<void>` (resolves when the generation has started), `state(workspaceId, repoId): Promise<OnboardingTourState>`

- [ ] Tests with in-memory deps: request counts everywhere; an unusable answer with and without usage; full, timeout, full; an internal error before and after the request; facts that hang -> `internal` after 30 s, no request even when they arrive later; a save that fails once after a full answer -> old tour, `internal`, the usage of the request, no second request; EC-8; `last_generation` equals the log line; unique phrases of README, TODO, env value, answer and error message are in no log call.
- [ ] `start`: 404; already running -> return; no clone -> `AppError('repo_not_cloned', ..., 409)`; then check and add to an in-memory `Set` without an `await` between, and start the run without awaiting it (A-2). `generating` is this set, so it is empty after a restart (AC-14).
- [ ] The run never rejects. Order: model choice; under `withTimeout` of 30,000 ms: HEAD commit (everything reads this one), tree, graph, texts, facts; basis `none` -> skeleton; `llmOnce`; one `completeStructured` with `maxRetries: 0`; finish.
- [ ] Finish: `save(nextRecord(...))`; if that fails, once more with the result `internal` and the same usage; then the log line, also when both saves failed; the set is left in `finally`, last.
- [ ] Reasons: `ConfigError` of `llmOnce` -> `no_key`; `unusableAnswerUsage(err)` -> `invalid_output`; name `TimeoutError` -> `timeout`; another error of the call -> `model_error`; everything else -> `internal`.
- [ ] Clone present = `clonePath` stored and `headCommit` not null. Log fields: `repoId, at, outcome, reason, modelRequests, provider, model, tokensIn, tokensOut, costUsd, durationMs`; `modelRequests` is `requests()` of `llmOnce`, `at` is taken once for log and record.
- [ ] Run `pnpm exec vitest run test/onboarding-tour-service.test.ts` in `server` -> pass

### Task 13: Routes and the whole path
**Module:** `server/` · **Skills:** `onion-architecture`, `fastify-best-practices`, `zod` · **Covers:** AC-9, AC-10, AC-14 to AC-18, AC-25, AC-34, AC-43, AC-46, NFR-1
**Files:**
- Create: `routes.ts`, `schemas.ts` in `server/src/modules/onboarding-tour/`
- Modify: `server/src/modules/index.ts`
- Test: `server/test/onboarding-tour-routes.it.test.ts`

**Consumes:** `OnboardingTourService`; the contract schemas; `modules/project-context/routes.ts` as the pattern; the container, which has every member of `OnboardingTourDeps`; overrides `llmFetch`, `repoSnapshots`
**Produces:** `GET` and `POST /repos/:id/onboarding-tour` of the spec's section Contracts

- [ ] Tests on Postgres with a temporary clone (`GitRepoSnapshotReader`), a seeded index, a counting `llmFetch`, a GitHub client that throws and a git client that records: all examples of the criteria; a 429 of the provider -> one request; AC-14: a full tour, then a regeneration whose `llmFetch` never answers, then a second `buildApp` on the same database -> `generating: false`, the earlier tour and `last_generation`; AC-18 by a failed clone job, then `POST .../refresh`; 404 for an unknown id.
- [ ] The plugin makes one service per app: `new OnboardingTourService(container, app.log)`.
- [ ] Run `pnpm exec vitest run test/onboarding-tour-routes.it.test.ts test/blast.it.test.ts test/routes-smoke.test.ts --no-file-parallelism`, `pnpm typecheck`, `pnpm lint` in `server`, `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations

## Verification
| Command or look | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/run-checks.mjs --it` | root | yes | `RESULT: PASS` |
| `git diff --stat cb7fe41 -- client/src/vendor/ui server/src/db` | root | no | only `nav.ts`, 1 insertion |
| AC-3, AC-5: the page in each state | browser | no | every line of `ui.md` sections 1, 3 |
| AC-4: a full tour and a skeleton, both themes | browser | no | every line of section 2 |
| AC-18: rename a clone folder, Clone again | browser | no | failed, cloning, then the page again |
| NFR-9, paid: express, flask, pomrok, read by the owner | browser | no | at least 8 of 9 "yes" |
| NFR-3, paid: the large repository, `durationMs` minus the model's time | browser, log | no | facts in 20 s, all in 120 s |
| NFR-5: contrast of the colours used, both themes | browser | no | text 4.5:1; icons, badges, lines 3:1 |
| NFR-6: the whole page by keyboard | browser | no | done, focus visible, targets 24 x 24 px |
| NFR-7: accessibility tree | browser | no | each message in a status region |

Paid generations: at most 8 in total, counted by the log line. The facts part of NFR-3 can be measured free of charge by a skeleton `no_key`.

## Out of scope
- All non-goals of the spec; correcting how the index finds routes; a resync that reports its failure; e2e flows.

## Risks
- The index takes `api.get('/x')` of client code for a route, so "Declares {n} routes" can be wrong. A fix would change Blast Radius: not done.
- The index can be older than the clone: a resync moves the clone first and writes the index tables one by one. A tour made in that window has files of the new commit (AC-20 holds) but maybe arrows or reasons of the old one; Regenerate corrects it. The spec has no rule for it.
- Indexing 5,000 to 15,000 files may exceed the 120 s of the runner: then only a skeleton for NFR-3. Try the resync of that repository before the demo.
- One strict request: a busy provider means a skeleton (decision 15 of the spec).
- `clone()` serves all features: the healthy-clone test guards it.
- `llmOnce` uses the `fetch` of Node, the other calls `node-fetch`: only a live generation proves it. Client and server meet first in the demonstration too: both use only the types of Task 1.

## Open questions
- The repository for NFR-3: the owner names it before the demo. No task depends on it.

## For reviewers
- **Architecture:** `llmOnce` next to `llm`; a new method in the legacy `repo-intel` service; the repeated literal `clone`; `ComposeService` declared twice; a generation outside `JobRunner`.
- **Security:** untrusted are README, TODO lines, names of files, scripts, services and variables, env values, model output, provider errors, symlinks. Look at `runGit` arguments, names in commands (AC-27), `rm` in `clone()`, block closing in the prompt, links and Markdown (AC-39, AC-49), mermaid labels, log calls (NFR-4).
