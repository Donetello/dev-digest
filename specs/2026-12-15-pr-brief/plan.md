# PR Brief Implementation Plan

**Goal:** on the Overview tab a reviewer presses Generate brief and gets a stored summary, risk areas and review focus made by one model request from facts; a press on a file opens it in Files changed.
**Spec:** `specs/2026-12-15-pr-brief/spec.md` (SPEC-03, approved), screen: `ui.md` next to it (sections 1-4 binding)
**Execution mode:** multi-agent (chosen by the owner, 2026-12-15)
**Plan files:** this file is the entry point: common sections, Tasks 1-6, Execution, Verification. Part 2, `plan-client.md` next to it, holds Tasks 7-10 and is governed by the Execution and Verification of this file (split by the owner, 2026-12-15).
**Architecture:** A new use case inside the legacy `reviews` module (`brief-service.ts`, `domain/brief-*.ts`, `repository/brief.repo.ts`) with its own narrow `BriefDeps`. It refreshes the PR from GitHub through a new `PullsRepository` method, reuses `IntentService.deriveForReview`, reads Blast radius through a `BlastService` facade of the container and sends one request through `container.llmOnce`. One JSON record per PR goes into the existing table `pr_brief`; `generating` and `last_failure` live in memory. The client (part 2) polls `GET /pulls/:id/brief`.

**Assumptions** (all accepted by the owner, 2026-12-15; D, E, F, J concern only the client and stand in `plan-client.md`)
- A. The refresh writes files, commits, `head_sha` and title in one transaction; the Intent step runs after it. `GET /pulls/:id` is unchanged.
- B. AC-13: any GitHub failure (no token, 4xx, 5xx, 20 s passed) = stored files + gap `files_not_refreshed`; a late answer is never written.
- C. The new brief object keeps the name `PrBrief`; old `Risk`, `Risks`, `RiskSeverity` stay. The unused content of `client/messages/en/brief.json` is replaced by the texts of `ui.md`.
- G. `pr_brief.json` = `{ brief, facts_at }`; `facts_at` is taken when the facts are read, after the Intent step; `new_intent` and `new_review` compare with it. JSON of another shape = no brief.
- H. F-3 "newest review of each agent" = the rule of `latestFindingRefs` (`reviews/domain.ts`: key agent id, else review id; newest first). Start of a review = `agent_runs.ran_at` via `reviews.run_id`, else `reviews.created_at`.
- I. NFR-2 counts the text of all messages; AC-28 never cuts inside a surrogate pair.
- K. The AC-11 test builds the app with `NODE_ENV=development`: under `test` the rate-limit plugin is not registered (`server/src/app.ts:140`). `app.ts` is not changed.
- L. The uncommitted files of other work (see Risks) are not touched, committed or moved by anybody.
- M. Verification names `verification.md` next to this plan; browser checks on the owner's dev stack on `Donetello/pomrok#12`; no migration.
- N. A file left out by NFR-2 also takes its findings out; `based_on`, gaps and the log count what was really sent.
- O. "Broken element" (Decision Q2) = a value that does not fit (unknown severity, empty text after trim, `line` not an integer ≥ 1). A missing field or a wrong JSON type fails the parse of the whole answer -> `invalid_output`; the strict JSON schema of the request forbids it anyway.
- P. F-2 "10 endpoints and 10 crons" is per symbol, like the 5 callers.

## Requirements
Text of the criteria: `spec.md`. Test names without `.test.ts(x)`; full paths in the tasks.

| ID | Tasks | Tests |
|---|---|---|
| AC-1 to AC-4, AC-32, AC-41 to AC-46, AC-52 to AC-56, NFR-5 to NFR-7 | 7-10 | see `plan-client.md`, "Requirements of this part" |
| AC-5, AC-6, AC-10, AC-11 | 5, 6 | `brief-service`, `brief-routes`, `brief-routes.it` |
| AC-7, AC-8, AC-21, AC-22 | 6, 7, 8 | `brief-routes.it`; `hooks/brief`, `PrBriefCard` |
| AC-9, AC-51 | 4, 5, 6 | `brief-repository.it`, `brief-service`, `brief-routes.it` |
| AC-12, AC-13, AC-14 | 4, 5, 6 | `brief-service`, `brief-routes.it`, `external-calls` |
| AC-15, AC-16, AC-17, AC-49, AC-50 | 2, 3 | `brief-facts`, `brief-prompt` |
| AC-18, AC-19, AC-20 | 5, 6 | `brief-service`, `brief-routes.it` |
| AC-23, AC-35, AC-36, AC-37, AC-38 | 5 | `brief-service` |
| AC-24 to AC-31, AC-48 | 3 | `brief-answer` |
| AC-33 | 3 | `brief-prompt` |
| AC-34, AC-57, NFR-8 | 1, 5 | `contracts`, `settings-models.it`, `brief-service` |
| AC-39 | 6, 8 | `brief-routes.it` + demonstration |
| AC-40 | 5, 6 | `brief-record`, `brief-routes.it` |
| AC-47, NFR-4 | 5 | `brief-service` |
| NFR-1 | 6, 7 | `brief-routes.it`, `hooks/brief` |
| NFR-2 | 3 | `brief-prompt` |
| NFR-3 | 5 | `brief-service` (fake timers) |
| NFR-9 | - | demonstration by the owner |

## Decisions
The owner, 2026-12-15, all as recommended:
- Q1 where the server part lives -> a separate use case inside `reviews` (own files, narrow deps); `IntentService` passed in; `BlastService` facade and the PR-refresh port from the container.
- Q2 a broken element of the answer -> only that element is dropped; no focus item left -> `invalid_output`; dropped elements count in `leftOut` of the log (assumption O).
- Q3 AC-11 -> one shared limit on the route, as `POST /pulls/:id/intent`.
- Q4 verification budget -> at most 10 brief requests on the default model.
- Rec-1 Intent through `deriveForReview` under a 60 s timeout; Rec-2 `committer_date` on `PrCommit`; Rec-3 refresh through a new `PullsRepository` method -> accepted.
- Execution -> multi-agent, waves and lanes as below; the plan is split in two files at the server / client boundary, `plan.md` stays the entry point. Assumptions A-P accepted.
- Uncommitted other work -> left as it is; a failure of its tests in `run-checks` is reported to the owner separately, not counted against the brief.

## Modules affected
| Module | What changes |
|---|---|
| `*/src/vendor/shared` | `contracts/brief.ts` (new brief shapes replace `PrBrief`), `contracts/platform.ts` (`committer_date`, `risk_brief` row) |
| `server/` | brief use case in `reviews`; `pulls` repository method; `octokit.ts` committer date; container getters |
| `client/` | Overview block, hooks, texts, jump and arrival in Files changed, toast kind, `lib/feature-models.ts` |

## Skills the implementer will apply
Rules 1-5 govern Tasks 1-6. Rules 6-10 (`frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `react-testing-library`, accessibility) govern Tasks 7-10 and stand in `plan-client.md`.

| Skill | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| `onion-architecture` | `server/src/**` | (1) `brief-service.ts` takes `BriefDeps` and `Log` from `reviews/ports.ts` plus the intent step; it never imports `container.ts`, a repository, `db/`, `fastify`, an adapter or another module. `domain/brief-*.ts` import only `zod`, types of `@devdigest/shared`, `@devdigest/reviewer-core` and `../domain.js`. (2) Only `container.ts` constructs `BriefRepository`, `PullsRepository`, `BlastService`; getters are typed as ports; `routes.ts` constructs `new BriefService(container, intents, app.log)`. | lane A of wave 2 |
| `drizzle-orm-patterns` | `repository/brief.repo.ts`, `pulls/repository.ts` | (3) Every write is one transaction that first locks the `pull_requests` row (`.for('update')`); a missing row means nothing is written and `false` is returned. | no |
| `fastify-best-practices`, `zod` | `routes.ts`, `schemas.ts`, `domain/brief-answer.ts`, `vendor/shared/**` | (4) Routes declare `params: IdParams` and `response`; the POST has no body schema; types come from `z.infer`; stored JSON and the model answer go through `safeParse`. | no |
| `security`, `typescript-expert` | all new files | (5) No text of a PR, a finding, the model or a provider error reaches a log, an error answer or a prompt outside `wrapUntrusted`. No `any`. | no |

## INSIGHTS applied
- `server` «SDK зовнішніх сервісів мають власні повтори…» -> `llmOnce` already has 0 retries; never wrap it in `withRetry`.
- `server` «`fastify-type-provider-zod`: POST без тіла…» -> no body schema on the POST.
- `server` «`pr_files` пише лише `GET /pulls/:id`…» -> the refresh of Task 4 writes `pr_files` itself.
- `server` «Модулю потрібне чуже…» -> the model choice comes from `container.featureModels`.
- `server` «8 серверних unit-тестів падають на Windows» and «Повний `vitest run` … skipped» -> known; rerun `*.it.test.ts` separately when more than one is skipped.
- root «Вихідні файли у checkout мають CRLF» -> change files with Edit/Write only. «`run-checks.mjs` після комітів показує `packages: none`» -> verification uses `--base ca63b65`.
- The `client` entries are applied in `plan-client.md`.

## Global Constraints
- No migration: `server/src/db/**` stays as it is. Nobody runs `db:migrate`, `db:generate` or `docker compose down`.
- `*/src/vendor/shared` changes only in Task 1, identically in both copies (`brief.ts`, `platform.ts` are not in `scripts/shared-sync-baseline.json`: no baseline update). `adapters.ts` is not touched. Other vendored code not at all.
- Layer and lint rules, their baselines and `scripts/known-test-failures.json` are not edited. No new packages.
- Intent, Blast radius, Smart Diff, reviews and `GET /pulls/:id` behave as today.
- Each task writes its failing tests first (the `Verify:` example of every covered criterion plus the cases named), then the code. No test calls a real model, GitHub or the network.
- Do not touch `server/INSIGHTS.md`, `server/src/platform/code-extract.ts`, `server/test/extract.test.ts`, `specs/2026-12-15-module-l05-demo/` (other work, uncommitted), nor `.claude/**`, `CLAUDE.md`, `specs/**`, `mcp/`, `e2e/`.
- Secrets never go into git, the database or a log.
- Implementers make no commits, pushes or pull requests.

## Execution
Each lane is one `implementer` pass that reads the common sections and its own tasks in the file named below. When the owner commits a lane, the message names its tasks and criteria (`T3 (AC-24, AC-25)`), so `verification.md` can walk AC -> task -> commit.

| Wave | Lane | Tasks | Plan file the lane reads | Files only this lane changes | Starts when |
|---|---|---|---|---|---|
| 1 | A | 1 | `plan.md` | `*/src/vendor/shared/**`, `client/src/lib/feature-models.ts`, `server/test/contracts.test.ts`, `server/test/settings-models.it.test.ts` | - |
| 2 | A | 2, 3, 4, 5, 6 | `plan.md` | `server/**` except the files of wave 1 | wave 1 is DONE, `pnpm typecheck` passes in `server` and `client` |
| 2 | B | 7, 8, 9, 10 | `plan-client.md` | `client/**` except the files of wave 1 | as lane A |

## Tasks (part 1; Tasks 7-10 are in `plan-client.md`)

### Task 1: Contract, model row of Settings
**Module:** `server/` + `client/` · **Skills:** `zod` · **Covers:** AC-34, AC-57, NFR-8; the shapes of AC-51 and **Contracts**
**Files:**
- Modify in `server/src/vendor/shared/` and `client/src/vendor/shared/` (identical): `contracts/brief.ts` (replace `PrBrief`), `contracts/platform.ts` (`PrCommit`, `FEATURE_MODELS` row `risk_brief`)
- Modify: `client/src/lib/feature-models.ts` (the same row: Settings reads it)
- Test: `server/test/contracts.test.ts`, `server/test/settings-models.it.test.ts` (lines 55-58 assert the old default)

**Consumes:** `spec.md` **Contracts** (binding)
**Produces** from `@devdigest/shared`, schema and type:
```ts
BriefRiskKind = z.enum(['security','db_migration','breaking_api','perf','deps','other'])
BriefRisk = { kind: BriefRiskKind; title: string; explanation: string; severity: RiskSeverity; files: string[] } // 1..3 files
BriefFocusItem = { path: string; reason: string; line: number | null } // int >= 1
BriefGap = { kind: 'no_intent' | 'blast_incomplete' | 'files_not_refreshed' } | { kind: 'files_cut'; given: number; total: number }
         | { kind: 'findings_outdated'; outdated: number; total: number } // discriminated union on kind
BriefFailureReason = z.enum(['no_key','no_files','model_error','timeout','invalid_output','internal'])
BriefOutdatedReason = z.enum(['new_commits','new_intent','new_review'])
PrBrief = { head_sha; generated_at /* ISO */; summary /* 1..600 */; risks: BriefRisk[] /* <= 5 */; review_focus: BriefFocusItem[] /* 1..5 */;
  gaps: BriefGap[]; based_on: { intent: boolean; files: number; findings: number }; provider; model;
  tokens_in: number | null; tokens_out: number | null; cost_usd: number | null }
PrBriefState = { generating: boolean; last_failure: { reason: BriefFailureReason; at: string } | null;
  outdated_reasons: BriefOutdatedReason[]; brief: PrBrief | null }   // GET answer
PrBriefStarted = { status: 'generating' }                              // POST answer
PrCommit: + committer_date: z.string().nullish()
FEATURE_MODELS risk_brief: label 'PR Brief', description 'Writes the summary, risk areas and review focus of a pull request.',
  defaultProvider 'openrouter', defaultModel 'deepseek/deepseek-v4-flash'
```

- [x] Tests: a full brief, a brief without risks, `brief: null` parse; unknown kind, gap or reason refused; a `files_cut` gap without numbers refused. `settings-models.it`: no choice -> the new default; a stored `risk_brief` choice -> that choice (NFR-8).
- [x] Write both copies; `Intent`, `BlastRadius`, `PrHistory`, `Risk`, `Risks` stay.
- [x] Run `node scripts/check-shared-sync.mjs` in the root; `pnpm exec vitest run test/contracts.test.ts test/settings-models.it.test.ts --no-file-parallelism` and `pnpm typecheck` in `server`; `pnpm typecheck` in `client` -> in sync, pass

### Task 2: Facts
**Module:** `server/` · **Skills:** `onion-architecture` · **Covers:** F-1 to F-6, AC-15, AC-16, AC-17, AC-49, AC-50
**Files:**
- Create: `server/src/modules/reviews/domain/brief-facts.ts`
- Test: `server/test/brief-facts.test.ts`

**Consumes:** `spec.md` "Fact rules" (binding); `classifyFile`, `SMART_DIFF_ROLE_ORDER` (`reviews/domain.ts`, `reviews/domain/smart-diff-rules.ts`)
**Produces:**
```ts
interface BriefReviewIn { reviewId: string; agentId: string | null; startedAt: Date; // newest review first
  findings: { file: string; startLine: number; severity: string; title: string; dismissed: boolean }[] }
interface BriefBlastIn { stats: { symbols: number; callers: number; endpoints: number; crons: number };
  downstream: { symbol: string; callers: { name: string; file: string; line: number }[]; endpoints: string[]; crons: string[] }[];
  degraded: boolean; reason: string | null }                       // = BlastView of blast/domain.ts, structurally
interface BriefIntentIn { intent: string; inScope: string[]; outOfScope: string[]; confidence: string }
interface CommitDates { commits: { sha: string; committerDate: string | null }[] } // null input: GitHub gave none
interface BriefFinding { severity: string; file: string; line: number; title: string; outdated: boolean }
interface BriefFacts { title: string; headSha: string; files: { path: string; role: SmartDiffRole; additions: number; deletions: number }[];
  filesTotal: number; blast: BriefBlastIn /* sliced */; findings: BriefFinding[]; intent: BriefIntentIn | null }
function buildBriefFacts(input: { title: string; headSha: string; lastReviewedSha: string | null;
  files: { path: string; additions: number; deletions: number }[]; blast: BriefBlastIn; reviews: BriefReviewIn[];
  intent: BriefIntentIn | null; commits: CommitDates | null }): BriefFacts;
function factGaps(f: { intent: boolean; blastDegraded: boolean; refreshed: boolean; filesGiven: number; filesTotal: number;
  findings: BriefFinding[] }): BriefGap[]; // order of ui.md section 3
```

- [x] Tests: F-1 order (role order, more changed lines first, then path in code-unit order) and the cut 151 -> 150 with `filesTotal` 151; F-2 slices (21 symbols, 6 callers, 11 endpoints per symbol, P); F-3: dismissed out, file outside the 150 out, title of 201 characters -> 200, 31 -> 30, current findings before outdated, then `CRITICAL`, `WARNING`, `SUGGESTION`, other, then file and line; F-5 title of 301 -> 300; F-6: every row of the rule, EC-25 to EC-28 (`lastReviewedSha` null or other, head commit missing in the list, a commit without date, a date after `startedAt`); AC-49 and AC-50 examples; EC-17 (complete and empty: no gap).
- [x] One reading of F-6 per review: current only when `lastReviewedSha === headSha` and the newest known committer date ≤ `startedAt`; "known" needs `commits` non-null, `headSha` in the list and a date on every commit. Dates compare as `Date`, not as text.
- [x] Run `pnpm exec vitest run test/brief-facts.test.ts` in `server` -> pass

### Task 3: Prompt and answer
**Module:** `server/` · **Skills:** `onion-architecture`, `zod`, `security` · **Covers:** AC-15, AC-16, AC-24 to AC-31, AC-33, AC-48, AC-49, NFR-2
**Files:**
- Create: `brief-prompt.ts`, `brief-answer.ts` in `server/src/modules/reviews/domain/`
- Test: `server/test/brief-prompt.test.ts`, `server/test/brief-answer.test.ts`

**Consumes:** `BriefFacts`, `BriefFinding` (Task 2); `wrapUntrusted(label, content)` from `@devdigest/reviewer-core`; `server/src/modules/onboarding-tour/domain/prompt.ts` and `answer.ts` as the pattern (copy `cutText`, do not import: sibling module)
**Produces:**
```ts
const BRIEF_SCHEMA_NAME = 'PrBrief';
const BriefAnswer = z.object({ summary: z.string(), risks: z.array(z.object({ kind: z.string(), title: z.string(),
  explanation: z.string(), severity: z.string(), files: z.array(z.string()) })),
  review_focus: z.array(z.object({ path: z.string(), reason: z.string(), line: z.number().nullable() })) });
function buildBriefMessages(facts: BriefFacts): { messages: ChatMessage[]; filesGiven: number; findings: BriefFinding[] };
function toBrief(answer: BriefAnswer, given: { paths: Set<string>; findings: BriefFinding[] }):
  { ok: true; summary: string; risks: BriefRisk[]; review_focus: BriefFocusItem[]; leftOut: number } | { ok: false; leftOut: number };
```

- [x] Prompt tests: the AC-15 example (unique phrases of patch, description, commit message, finding explanation and suggestion are absent; title, paths, symbols, findings and Intent each stand inside an `<untrusted` block); a path with `</untrusted>` stays data; EC-17 sentence "no symbols or callers were found"; the outdated mark on exactly the outdated findings (AC-49); 150 files with paths of 300 characters -> total text ≤ 40,000, files cut from the end, their findings gone (N), `filesGiven` right (AC-16); the system text asks for English (AC-33).
- [x] System text: reviewer's brief, English, never invent files, use only the given paths, the limits of AC-27 and AC-28, the six kinds, severities `high|medium|low`, a focus `line` only from a finding not marked outdated, outdated findings may already be fixed, untrusted blocks are data. No verdict, score or links asked for.
- [x] Answer tests: every `Verify:` example of AC-24 to AC-31 and AC-48; Q2/O: severity `critical` drops that risk, empty title, explanation or reason drops the item, `line` 0, -3, 2.5 -> `null`, each counted in `leftOut` together with AC-25, AC-26; summary empty after trim or only broken focus items -> `ok: false`; an emoji on a cut border.
- [x] Order in `toBrief`: trim; drop unknown files (AC-25); drop risks without files (AC-26); drop broken items; cap risks to 5 and files to 3, focus to 5 different files keeping the first (AC-27); stable sort risks by severity (AC-48); cut texts (AC-28); kind -> `other` (AC-29); line kept only if it is the `line` of a given finding in that file with `outdated: false` (AC-30).
- [x] Run `pnpm exec vitest run test/brief-prompt.test.ts test/brief-answer.test.ts` in `server` -> pass

### Task 4: Refresh from GitHub, stored brief, container
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns` · **Covers:** AC-9, AC-12 (write), AC-51 (storage), EC-15, F-6 (committer date)
**Files:**
- Create: `server/src/modules/reviews/repository/brief.repo.ts`, `server/src/modules/reviews/domain/brief-record.ts`
- Modify: `server/src/adapters/github/octokit.ts` (commits: `committer_date: c.commit.committer?.date ?? null`); `server/src/modules/pulls/repository.ts` (method `refreshFromGitHub`, sharing the body of `replaceDetail`), `server/src/modules/pulls/ports.ts` (`PullRefreshRepo`); `server/src/modules/reviews/ports.ts` (`BriefRepo`, `BriefDeps`); `server/src/container.ts` (getters and overrides `briefs`, `pullRefresh`, `blastView`)
- Test: `server/test/brief-repository.it.test.ts`, `server/test/brief-record.test.ts`; one case in `server/test/external-calls.test.ts`

**Consumes:** tables `pr_brief(pr_id, json)`, `pull_requests` (`head_sha`, `last_reviewed_sha`, `title`), `pr_files`, `pr_commits`, `reviews`, `findings`, `agent_runs` (`ran_at`), `pr_intent` (`updated_at`); `PrBrief`, `BriefOutdatedReason` (Task 1); `BriefReviewIn` (Task 2); `BlastService` (`modules/blast/service.ts`), constructed in the container like `projectContext`
**Produces:**
```ts
// domain/brief-record.ts
interface StoredBrief { brief: PrBrief; factsAt: string }      // json: { brief, facts_at }
function outdatedReasons(stored: StoredBrief, now: { headSha: string; intentUpdatedAt: Date | null; lastReviewAt: Date | null }): BriefOutdatedReason[];
// reviews/ports.ts
interface BriefPull { id: string; number: number; title: string; headSha: string; lastReviewedSha: string | null; repo: { owner: string; name: string } }
interface BriefRepo {
  getPull(workspaceId: string, prId: string): Promise<BriefPull | undefined>;
  listFiles(prId: string): Promise<{ path: string; additions: number; deletions: number }[]>;
  listReviews(prId: string): Promise<BriefReviewIn[]>;          // newest first, A-H
  freshness(prId: string): Promise<{ intentUpdatedAt: Date | null; lastReviewAt: Date | null }>;
  read(prId: string): Promise<StoredBrief | null>;              // other shape -> null
  save(prId: string, record: StoredBrief): Promise<boolean>;    // false: the PR is gone
}
interface BriefDeps {
  briefs: BriefRepo; intents: Pick<IntentRepo, 'get'>; featureModels: FeatureModelSettings;
  github(): Promise<Pick<GitHubClient, 'getPullRequest'>>;
  pullRefresh: { refreshFromGitHub(prId: string, detail: PrDetail): Promise<boolean> }; // files, commits, head_sha, title
  blastView: { get(workspaceId: string, prId: string): Promise<BriefBlastIn> };
  llmOnce(id: 'openai' | 'anthropic' | 'openrouter'): Promise<{ provider: LLMProvider; requests(): number }>;
}
```

- [x] Integration tests: two saves -> one row, the newer (AC-9); PR deleted -> `false`, nothing written (EC-15); stored JSON of another shape -> `null`; a new app on the same database reads the same brief with provider, model, tokens, cost, `based_on` (AC-51); `listReviews` order and `startedAt` from the run, else from the review; `refreshFromGitHub` replaces files and commits and sets `head_sha` and title, two at once leave one set; `freshness` gives the newest review and the Intent time. Record tests: each reason of the table "Outdated", none, all three.
- [x] `external-calls`: `getPullRequest` maps `committer_date` from `commit.committer.date`, `committed_at` stays the author date.
- [x] Run `pnpm exec vitest run test/brief-repository.it.test.ts test/brief-record.test.ts test/external-calls.test.ts --no-file-parallelism`, `pnpm typecheck` in `server`; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations

### Task 5: The generation
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** AC-5, AC-6, AC-10, AC-12 to AC-14, AC-18 to AC-20, AC-23, AC-34 to AC-38, AC-40, AC-47, AC-50, AC-51, NFR-1, NFR-3, NFR-4
**Files:**
- Create: `server/src/modules/reviews/brief-service.ts`
- Test: `server/test/brief-service.test.ts`

**Consumes:** `BriefDeps`, `BriefRepo`, `Log`, `IntentEvents` (`reviews/ports.ts`); Tasks 2-4 domain; `withTimeout`, `TimeoutError` (`platform/resilience`), `unusableAnswerUsage` (`platform/structured`), `ConfigError`, `NotFoundError` (`platform/errors`), `FEATURE_MODELS`; the intent step `{ deriveForReview(workspaceId, prId, events): Promise<StoredIntent | undefined> }`; `modules/onboarding-tour/service.ts` and `domain/outcome.ts` as the pattern (copy, do not import)
**Produces:** `class BriefService(deps: BriefDeps, intentStep, log?: Log)`: `start(workspaceId, prId): Promise<void>` (404 `NotFoundError`; resolves once started), `state(workspaceId, prId): Promise<PrBriefState>`

- [x] Tests with in-memory deps and a fake `llmOnce` that counts: every `Verify:` example of the criteria listed; two `start` at once -> one generation; `no_key` -> 0 requests, GitHub and Intent untouched; GitHub throws, hangs 21 s, has no token -> stored files and the gap; no files -> `no_files`, 0 requests; Intent current -> not called; Intent missing, older, failing, hanging 61 s -> the gap, no Intent text in the request; save returns `false` or throws -> `internal`, old brief kept; `last_failure` set, cleared by the next `start`, never after a brief; NFR-3 with fake timers: GitHub, Intent and model never answer -> end within 180 s, reason `timeout`; NFR-4: unique phrases of title, finding title, model answer and provider error message in no log call; AC-34 the stored choice and the default reach `llmOnce` and `model`.
- [x] `start`: `getPull` (404); if running return; check-and-add to an in-memory `Set` with no `await` between; clear `last_failure`; run without awaiting. `generating` is this set, so it is empty after a restart (AC-10).
- [x] The run never rejects. Order: model choice (`featureModelOverride(workspaceId, 'risk_brief')`, else the registry default); `llmOnce(provider)` (`ConfigError` -> `no_key`); refresh under `withTimeout(20_000)`: `github()` then `getPullRequest`, then `pullRefresh.refreshFromGitHub`; any failure -> gap (B), head = stored; files (none -> `no_files`); Intent: `intents.get`, current when `headSha === head`, else `withTimeout(intentStep.deriveForReview(ws, prId, noopEvents), 60_000)` and current only when the result has `headSha === head`; facts under `withTimeout(10_000)` (`blastView.get`, `listReviews`, `getPull` again); `factsAt = now`; one `completeStructured({ model, schema: BriefAnswer, schemaName, messages, temperature: 0, timeoutMs: 90_000, maxRetries: 0 })` under `withTimeout(90_000)`; `toBrief`; save; log; leave the set in `finally`.
- [x] Reasons: `unusableAnswerUsage(err)` -> `invalid_output` (with usage); `toBrief` not ok -> `invalid_output` (with usage); name `TimeoutError` -> `timeout`; another error of the call -> `model_error`; anything else -> `internal`. Usage 0/0 or absent = `null` tokens and cost.
- [x] One log line `pr brief: generated`: `prId, outcome ('brief' | 'failed'), reason (null | reason), gaps (kinds), findings, findingsOutdated, briefRequests (requests()), intent ('derived' | 'reused' | 'missing'), provider, model, tokensIn, tokensOut, costUsd, leftOut, durationMs`. Nothing else is logged by the service.
- [x] `state`: 404; `read`; `outdatedReasons` with the stored PR head and `freshness` (empty without a brief).
- [x] Run `pnpm exec vitest run test/brief-service.test.ts` in `server` -> pass

### Task 6: Routes and the whole path
**Module:** `server/` · **Skills:** `onion-architecture`, `fastify-best-practices`, `zod` · **Covers:** AC-5, AC-6, AC-9 to AC-14, AC-18, AC-19, AC-22, AC-34, AC-39, AC-40, AC-51, NFR-1
**Files:**
- Modify: `server/src/modules/reviews/routes.ts` (two routes, service construction), `server/src/modules/reviews/schemas.ts` (re-export `PrBriefState`, `PrBriefStarted`, as `onboarding-tour/schemas.ts` does)
- Test: `server/test/brief-routes.it.test.ts`, `server/test/brief-routes.test.ts`

**Consumes:** `BriefService`; the container with every member of `BriefDeps`; overrides `llmFetch`, `github`, `secrets`; `server/test/onboarding-tour-routes.it.test.ts` (Postgres, counting `llmFetch`) and `server/test/blast-routes.test.ts` (no database) as patterns
**Produces:** `GET /pulls/:id/brief` -> 200 `PrBriefState`; `POST /pulls/:id/brief` -> 202 `PrBriefStarted`, `config: { rateLimit: { max: 5, timeWindow: '1 minute' } }`; 404 `not_found`; 422 for a non-UUID id

- [x] Integration tests: import, open the page (GET detail and brief) twice, run a review -> 0 brief requests (AC-5, NFR-1); two POST at once -> two 202, one request, one log line (AC-6); a GitHub fake whose PR got a new commit with a new file -> the captured request names it, `head_sha` is the new commit, `pr_files` has it (AC-12, AC-22); GitHub fails with 25 stored files -> the gap (AC-13); a PR without files and GitHub failing -> `no_files`, 0 requests (AC-14); no Intent / Intent of an older commit -> a stored Intent of the head commit, its text in the request (AC-18); current Intent -> 1 request in total (AC-19); a brief, then a second app on the same database while a regeneration hangs -> `generating: false`, the earlier brief (AC-10); a new head, a new Intent, a review after the brief -> each reason, none after a regeneration (AC-40); GET never calls GitHub or the model (AC-39).
- [x] `brief-routes.test.ts` (no database, `NODE_ENV=development`, K): six POST -> the sixth 429 (AC-11); 422 and 404.
- [x] Run `pnpm exec vitest run test/brief-routes.it.test.ts test/brief-routes.test.ts test/routes-smoke.test.ts --no-file-parallelism`, `pnpm typecheck`, `pnpm lint` in `server`; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` in the root -> pass, 0 new violations

## Verification
Covers both plan files. Run by the main session after the last pass. The `plan-verifier` report goes to the single `specs/2026-12-15-pr-brief/verification.md`: the matrix AC -> task -> test -> commit for Tasks 1-10, the paid generations, the demonstrations below.

| Command or look | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/run-checks.mjs --base ca63b65 --it` | root | yes | `RESULT: PASS`, `packages:` lists `server`, `client`; known Windows failures apart; a failure in tests of the other uncommitted work (Risks) is reported to the owner separately |
| AC-1, AC-3, AC-7, AC-8, NFR-7: `#12` before the press, running, reload while running, the end; a provider without a key chosen in Settings, then restored | browser on :3000 | no | every state of `ui.md` sections 1, 3; announcements in the status region |
| AC-2, AC-52: a brief with risks; one without (`#13` or `#14`) | browser | no | every line of section 2 and the source line |
| AC-39, NFR-1: reload Overview | browser, network | no | only `GET .../brief`, no POST |
| AC-41, AC-42, AC-44, AC-46: a focus item in the middle of 25 files, a second file of a risk, an item with a line | browser | no | the tab, the file open, under the headers, marked; the line highlighted |
| AC-54: scroll to the last item, press, Back; open a risk, press its second file, Back | browser | no | Overview, same place, focus on the pressed control |
| NFR-5: contrast of the colours used, dark and light theme | browser | no | text 4.5:1, icons and marks 3:1 |
| NFR-6: generate, open a risk, jump, all by keyboard | browser | no | visible focus, names with the file, targets 24 x 24 px, focus on the opened file |
| NFR-9: briefs of `#12`, `#13`, `#14` read by the owner | browser | no | at least 8 of 9 "yes" |
| Budget: count of `pr brief: generated` lines in the API log | log | no | at most 10 brief requests, default model |

## Out of scope
- All non-goals of the spec; e2e flows; any change of `GET /pulls/:id`, the Intent, Blast radius or Smart Diff.

## Risks
- Uncommitted other work (`server/INSIGHTS.md`, `server/src/platform/code-extract.ts`, `server/test/extract.test.ts`, `specs/2026-12-15-module-l05-demo/`) stays as it is: nobody commits or moves it. `run-checks.mjs` sees it in the diff and runs `extract.test.ts` together with this work; if those tests fail, that is reported to the owner separately and not counted against the brief.
- The refresh writes `head_sha`: the PR list may show "needs review" before its own 60-second sync (Rec-3, accepted).
- A timed-out Intent step goes on and may store an Intent later; the brief then reports `new_intent` (EC-21, intended).
- Scroll and focus restore after Back and the offset under two sticky headers are not testable in jsdom: only the demonstration proves them.
- Client and server first meet in the demonstration; both use only the types of Task 1.

## For reviewers
- **Architecture:** a new use case in the legacy `reviews` module with its own `BriefDeps`; `BlastService` constructed in the container as a facade; a second write method in `PullsRepository`; `cutText` and the outcome helpers copied from `onboarding-tour`.
- **Security:** untrusted: PR title, paths, symbol/endpoint/cron names, Intent, finding titles, model answer, commit dates, `file`/`line` in the address, provider errors. Look at the prompt blocks (Task 3), the log line (NFR-4), `toBrief` filters (AC-24 to AC-30), rendering as text (AC-32), the address parsing (AC-56), the rate limit (AC-11).
