# Conventions Extractor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scan a repo for house conventions, let the user accept/reject/edit candidates, and save the accepted ones as one `repo-conventions` skill.

**Architecture:** New server module `conventions` (onion layout) makes one structured LLM call over files picked by code, verifies every candidate's evidence in code, and stores candidates in the existing `conventions` table. The client page `/repos/[repoId]/conventions` shows cards and a create-skill modal; the skill is saved through the existing `POST /skills` with source `extracted`.

**Tech Stack:** Fastify 5, Drizzle, Zod, vitest (+ testcontainers) · Next.js 15, TanStack Query, next-intl, Testing Library.

**Spec:** `specs/conventions/spec.md`

## Global Constraints

- Branch `Module-L02`; no commits unless the owner asks.
- Server code follows `.claude/skills/onion-architecture`; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` and `pnpm lint` report zero new violations.
- Migrations are generated only (`cd server && pnpm db:generate`); never hand-edit `src/db/migrations/**`.
- `vendor/shared` changes are made identically in `server/` and `client/`; `node scripts/check-shared-sync.mjs` stays green.
- Client: data only through `lib/hooks/*`; visible text only through next-intl (`messages/en/conventions.json`).
- Files for the model are chosen by `repoIntel.getConventionSamples(repoId, 12)`; exactly one `completeStructured` call per scan, `schemaName: 'ConventionExtraction'`.
- Skill is stored with type `convention`, source `extracted`.
- Server baseline on Windows: the 8 known failures in `indexer-pipeline.test.ts` / `git-adapter-safety.test.ts` are not regressions.

## Review Focus

1. Evidence snippet differs from the file only by whitespace or CRLF (Windows clones) → still verified; line numbers come from the file.
2. Model returns a path outside the sample (`../.env`, a file it was never shown) → candidate dropped, the path is never read from disk.
3. Repo has no clone or no index → scan fails with a readable message on the page and makes no LLM call.
4. Re-scan after decisions → accepted and rejected rows stay as they are; a new candidate repeating a decided rule is not added.
5. A skill named `repo-conventions` already exists → the modal shows the name error with a free suggestion; with zero accepted candidates "Create skill" is disabled.

Tests for these: 1, 2 → Task 2; 3, 4 → Task 3; 5 → Task 6.

---

### Task 1: Data — schema columns, migration, contracts

**Files:**
- Modify: `server/src/db/schema/knowledge.ts` (table `conventions`)
- Generate: `server/src/db/migrations/*` via `pnpm db:generate`
- Modify: `server/src/vendor/shared/contracts/knowledge.ts` and `client/src/vendor/shared/contracts/knowledge.ts` (identical edits)
- Modify: `server/src/modules/skills/domain.ts` (`ImportedSource`, `newSkill`)
- Test: `server/test/skills-domain.test.ts`, `server/test/contracts.test.ts`

**Produces:**
- Columns: `rejected boolean not null default false`, `category text`, `evidence_start_line integer`, `evidence_end_line integer`, `created_at` (`now()` helper).
- Contract:
  ```ts
  ConventionCandidate = { id, rule, evidence_path, evidence_snippet, confidence, accepted,
    rejected: z.boolean(), category: z.string().nullable(),
    evidence_start_line: z.number().int().nullable(), evidence_end_line: z.number().int().nullable() }
  ConventionDecision = z.enum(['pending', 'accepted', 'rejected'])
  UpdateConventionInput = z.object({ rule: z.string().optional(), decision: ConventionDecision.optional() })
  ConventionList = z.object({ candidates: z.array(ConventionCandidate), last_scan_at: z.string().nullable() })
  ImportedSkillSource = z.enum(['imported_file', 'community', 'extracted'])
  ```
- `newSkill({ source: 'extracted' })` → `{ type: 'convention', source: 'extracted', enabled: false, vetted: false }`: the type is forced, and like every imported source it starts disabled and unvetted whatever `enabled` says (ruling after the Task 1 review: extracted text is model output over an untrusted clone).

- [ ] Write failing tests: `newSkill` with `source: 'extracted', type: 'custom', enabled: true` returns type `convention`, enabled `false`, vetted `false`. `ConventionCandidate.parse` accepts a row with the new fields.
- [ ] Run `pnpm exec vitest run test/skills-domain.test.ts test/contracts.test.ts` → FAIL.
- [ ] Edit schema, contracts (both copies), domain; run `pnpm db:generate`.
- [ ] Run the tests → PASS; `pnpm typecheck` in `server/` and `client/`; `node scripts/check-shared-sync.mjs` → no new drift.

### Task 2: Server domain — prompt input, evidence verification

**Files:**
- Create: `server/src/modules/conventions/domain.ts`
- Test: `server/test/conventions-domain.test.ts`

**Produces:**
```ts
export const SAMPLE_FILE_COUNT = 12;
export const CONVENTION_LIMITS = { ruleMax: 500, sampleChars: 8_000, configChars: 4_000, maxCandidates: 20 };
export const CONFIG_FILES: readonly string[]; // package.json, tsconfig.json, eslint.config.{js,mjs,cjs,ts}, .eslintrc(.json|.js|.cjs|.yml)?, .prettierrc(.json|.js|.yml)?, prettier.config.{js,mjs,cjs}
export const EXTRACTION_SCHEMA_NAME = 'ConventionExtraction';
export const ConventionExtraction: z.ZodType<{ candidates: RawCandidate[] }>;
export interface RawCandidate { rule: string; category: string; evidence_path: string; evidence_snippet: string; confidence: number }
export interface SourceFile { path: string; content: string }
export type Decision = 'pending' | 'accepted' | 'rejected';
export interface ConventionRecord { id; workspaceId; repoId; rule; category: string | null; evidencePath; evidenceSnippet;
  evidenceStartLine: number | null; evidenceEndLine: number | null; confidence: number; accepted: boolean; rejected: boolean; createdAt: Date }
export type NewConvention = Omit<ConventionRecord, 'id' | 'workspaceId' | 'repoId' | 'accepted' | 'rejected' | 'createdAt'>;
export function locateSnippet(content: string, snippet: string): { startLine: number; endLine: number; text: string } | null;
export function verifyCandidates(raw: RawCandidate[], samples: SourceFile[], decidedRules: string[]): NewConvention[];
export function buildExtractionMessages(samples: SourceFile[], configs: SourceFile[]): ChatMessage[];
export function decisionPatch(d: Decision): { accepted: boolean; rejected: boolean };
```
`locateSnippet` compares line by line after trimming each line and collapsing inner whitespace, ignores blank leading/trailing snippet lines, and returns the matched lines exactly as they are in the file (`text`). `verifyCandidates` drops a candidate when its path is not one of `samples`, the snippet is empty or not located, the rule is blank, or its rule (case/whitespace-insensitive) equals one in `decidedRules` or an earlier candidate; it stores `text` as the snippet, clamps confidence to 0..1, cuts the rule to `ruleMax`, keeps at most `maxCandidates`. `buildExtractionMessages` returns one system and one user message; the user message lists each file as a fenced block headed by its path, truncated to the char limits, and the system message tells the model to cite a verbatim snippet of 1–8 lines from a listed file and to give a 1–3 word lowercase category.

- [ ] Write failing tests:
  - `locateSnippet('a\r\n  const x = 1;\r\n  return x;\r\n', 'const x = 1;\nreturn x;')` → `{ startLine: 2, endLine: 3, text: '  const x = 1;\n  return x;' }`; a snippet absent from the file → `null`.
  - `verifyCandidates`: keeps a grounded candidate with code-computed lines; drops `evidence_path: '../.env'`, a path not in samples, a snippet not in the file, a rule equal to a decided rule in different case, and the second of two identical rules.
  - `buildExtractionMessages`: user message contains every sample path and config path; a 20 000-char file is cut to `sampleChars`.
- [ ] Run `pnpm exec vitest run test/conventions-domain.test.ts` → FAIL.
- [ ] Implement `domain.ts`.
- [ ] Run → PASS.

### Task 3: Server use cases — extract, list, decide

**Files:**
- Create: `server/src/modules/conventions/ports.ts`, `server/src/modules/conventions/service.ts`
- Test: `server/test/conventions-service.test.ts`

**Consumes:** Task 2 exports; `readContainedFile` (`platform/contained-read.ts`); `LLMProvider` (`@devdigest/shared`); `MockLLMProvider` (`adapters/mocks.ts`, tests only).

**Produces:**
```ts
// ports.ts
export interface ConventionsRepo {
  getRepo(workspaceId: string, repoId: string): Promise<{ id: string; clonePath: string | null } | undefined>;
  getModelChoice(workspaceId: string): Promise<{ provider: 'openai' | 'anthropic' | 'openrouter'; model: string } | undefined>;
  list(workspaceId: string, repoId: string): Promise<ConventionRecord[]>;          // oldest first
  replacePending(workspaceId: string, repoId: string, rows: NewConvention[]): Promise<void>; // one transaction
  get(workspaceId: string, id: string): Promise<ConventionRecord | undefined>;
  update(workspaceId: string, id: string, patch: { rule?: string; accepted?: boolean; rejected?: boolean }): Promise<ConventionRecord | undefined>;
}
export interface ConventionsDeps {
  conventions: ConventionsRepo;
  repoIntel: { getConventionSamples(repoId: string, n: number): Promise<string[]> };
  llm(id: 'openai' | 'anthropic' | 'openrouter'): Promise<LLMProvider>;
}
// service.ts
export interface ConventionListResult { candidates: ConventionRecord[]; lastScanAt: Date | null }
export class ConventionsService {
  constructor(deps: ConventionsDeps);
  list(workspaceId: string, repoId: string): Promise<ConventionListResult>;
  extract(workspaceId: string, repoId: string): Promise<ConventionListResult>;
  update(workspaceId: string, id: string, input: { rule?: string; decision?: Decision }): Promise<ConventionRecord>;
}
```
Errors: unknown repo → `NotFoundError('Repo not found')`; no clone → `AppError('repo_not_cloned', 'The repository is not cloned yet', 409)`; no sample files (none returned or none readable) → `AppError('repo_not_indexed', 'Index the repository before scanning for conventions', 409)`; the LLM call throws → `AppError('extraction_failed', 'The model call failed: <message>', 502)`; unknown candidate → `NotFoundError('Convention not found')`. Model: `getModelChoice` or the `conventions` entry of `FEATURE_MODELS`. `lastScanAt` = newest `createdAt`, `null` when there are no rows. `update` with a blank `rule` → `ValidationError`.

- [ ] Write failing tests with an in-memory `ConventionsRepo` (domain types), a temp-dir clone with two source files and a `tsconfig.json`, and `new MockLLMProvider('openai', { structuredBySchema: { ConventionExtraction: fixture } })` where the fixture has one grounded candidate, one with a snippet that is not in the file, and one with path `../outside.ts`:
  - `extract` returns exactly the grounded candidate; `llm.calls.filter(c => c.method === 'completeStructured')` has length 1; its user message contains both sample paths and `tsconfig.json`; `req.model` is the repo's model choice.
  - accept the candidate, reject a second one, run `extract` again with a fixture repeating both rules plus one new → accepted and rejected rows keep their ids and flags, only the new rule is added.
  - `clonePath: null` → rejects with code `repo_not_cloned`, zero LLM calls; `getConventionSamples` → `[]` → `repo_not_indexed`, zero LLM calls.
  - LLM throwing → code `extraction_failed`, stored rows untouched.
  - `update(..., { decision: 'rejected' })` on an accepted row → `accepted: false, rejected: true`; `{ rule: '  ' }` → `ValidationError`.
- [ ] Run `pnpm exec vitest run test/conventions-service.test.ts` → FAIL.
- [ ] Implement `ports.ts`, `service.ts`.
- [ ] Run → PASS.

### Task 4: Server infrastructure and HTTP

**Files:**
- Create: `server/src/modules/conventions/repository.ts`, `schemas.ts`, `routes.ts`
- Modify: `server/src/container.ts` (getter `conventions: ConventionsRepo`, override `conventions?`), `server/src/modules/index.ts`
- Modify: `server/test/routes-smoke.test.ts` if it enumerates modules
- Test: `server/test/conventions-routes.it.test.ts`

**Consumes:** Task 3 `ConventionsService`, `ConventionsRepo`.

**Produces (HTTP):**
- `GET /repos/:id/conventions` → `ConventionList`
- `POST /repos/:id/conventions/extract` → `ConventionList`
- `PATCH /conventions/:id` body `UpdateConventionInput` with `rule` trimmed, 1..500 chars → `ConventionCandidate`
- `POST /skills` now accepts `source: 'extracted'` (Task 1) → skill with `type: 'convention'`, `source: 'extracted'`.

`replacePending` deletes rows of the repo where `accepted = false and rejected = false`, then inserts, in one transaction. `getModelChoice` reads the `feature_models` settings row and validates `conventions` with `FeatureModelChoice`.

- [ ] Write the failing integration test (pattern of `skills-routes.it.test.ts`: real Postgres, `app.inject`, container overrides `llm.openai = MockLLMProvider`, `repoIntel` mock returning the sample paths, repo row with `clonePath` = temp dir): extract → 200 with one candidate carrying `evidence_start_line`; `GET` returns the same list and a non-null `last_scan_at`; `PATCH` with `decision: 'accepted'` → `accepted: true`; `PATCH` an unknown uuid → 404; `POST /skills` with `source: 'extracted', type: 'custom', enabled: true` → 201, `type: 'convention'`, `source: 'extracted'`, `enabled: false`, `needs_vetting: true`; a repo of another workspace id → 404.
- [ ] Run `pnpm exec vitest run test/conventions-routes.it.test.ts` → FAIL.
- [ ] Implement repository, schemas (DTO mapper `toConventionDto`), routes, container getter, registry line.
- [ ] Run → PASS. Then `pnpm typecheck`, `pnpm lint`, `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` → no new violations.

### Task 5: Client data layer and skill draft

**Files:**
- Create: `client/src/lib/hooks/conventions.ts`, `client/src/lib/skill-rules.ts`
- Modify: `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/index.ts`, `client/src/app/skills/constants.ts` and `helpers.ts` (re-export the moved rules)
- Create: `client/src/app/repos/[repoId]/conventions/helpers.ts`
- Test: `client/src/lib/hooks/conventions.test.tsx`, `client/src/app/repos/[repoId]/conventions/helpers.test.ts`

**Produces:**
```ts
// lib/skill-rules.ts — moved from app/skills, unchanged behaviour
export const SKILL_NAME_PATTERN; export const SKILL_LIMITS;
export function isValidSkillForm(v): boolean; export function freeSkillName(name, taken): string;
// lib/hooks/conventions.ts
queryKeys.conventions(repoId)
export function useConventions(repoId: string): UseQueryResult<ConventionList>;
export function useExtractConventions(repoId: string): UseMutationResult<ConventionList, ApiError, void>; // writes the result into the query cache
export function useUpdateConvention(repoId: string): UseMutationResult<ConventionCandidate, ApiError, { id: string; patch: UpdateConventionInput }>; // replaces the row in the cache
// conventions/helpers.ts
export const DEFAULT_SKILL_NAME = 'repo-conventions';
export function decisionOf(c: ConventionCandidate): 'pending' | 'accepted' | 'rejected';
export function evidenceLabel(c: ConventionCandidate): string;   // "path:33-36", "path:25", or "path"
export function buildSkillDraft(repoFullName: string, accepted: ConventionCandidate[]): { name: string; description: string; body: string };
```
Draft body, exactly:
```
# repo-conventions

House conventions detected in this repo. Flag changes that violate any rule below and cite the offending `file:line`.

## <category or "convention">
<rule>
Detected in `<evidenceLabel>`.
```
one `##` block per accepted candidate, blank line between blocks. Description: `"<n> house conventions extracted from <repoFullName>"` (`"1 house convention …"` for one).

- [ ] Write failing tests: `buildSkillDraft` with two accepted candidates contains both rules and both evidence labels and the description `2 house conventions extracted from acme/payments-api`; `evidenceLabel` for 33–36, 25–25 and null lines; `useUpdateConvention` replaces the candidate in the `conventions(repoId)` cache without a refetch; `useExtractConventions` puts the returned list in the cache.
- [ ] Run `pnpm exec vitest run src/lib/hooks/conventions.test.tsx "src/app/repos/[repoId]/conventions"` → FAIL.
- [ ] Implement; move the skill rules and re-export them from the old paths.
- [ ] Run → PASS, plus the existing skills tests.

### Task 6: Client page — cards and create-skill modal

**Files:**
- Create: `client/src/app/repos/[repoId]/conventions/page.tsx`
- Create under `…/conventions/_components/`: `ConventionsView/`, `ConventionCard/`, `CreateSkillModal/` (each `Name.tsx`, `index.ts`, `styles.ts`, `Name.test.tsx`)
- Modify: `client/messages/en/conventions.json` (add keys; keep the existing ones)
- Check: the sidebar "Conventions" item links to `/repos/<repoId>/conventions`; fix the href in `components/app-shell` if it does not.

**Consumes:** Task 5 hooks and helpers; `githubBlobUrl(full_name, default_branch, path, start, end)` from `lib/github-urls.ts`; `useCreateSkill`, `useSkills`.

**Behaviour:**
- `ConventionsView({ repoId })`: header "Conventions in `<full_name>`", subtitle, counter "`x` of `n` accepted", `Re-scan` and `Create skill` (disabled when nothing is accepted). No candidates and no scan running → empty state with `Run extraction`. Scan running → `Scanning…` on the button. Scan error → inline `ErrorState` titled "Extraction failed" with the server message; the previous list stays. Load error → `loadError`. Unknown repo → `RepoNotFound`.
- `ConventionCard({ candidate, repo, onDecide, onSaveRule, busy })`: rule text with an Edit button (textarea + Save/Cancel; Save disabled when blank or unchanged), category chip, decision badge (`Accepted` / `Rejected`), evidence header as a link opening GitHub in a new tab, snippet in `<pre>`, confidence bar with "`NN`% confidence", buttons Accept and Reject with `aria-pressed`; pressing the active one returns the card to pending.
- `CreateSkillModal({ repoFullName, accepted, onClose })`: fields Name (slug rules, taken-name error with "Use `<free name>`"), Description, a note instead of an Enabled switch ("Saved disabled — review the merged body, then enable it on the Skills page before it reaches an agent's prompt."), Skill body textarea prefilled from `buildSkillDraft` with a token count; Cancel / Create skill. Save calls `useCreateSkill` with `{ name, description, type: 'convention', body, source: 'extracted' }`, then navigates to `/skills/<id>`. A 409 marks the name as taken.

- [ ] Write failing tests:
  - View: empty state shows `Run extraction`; clicking it POSTs `/repos/r1/conventions/extract` and renders the returned rules; a 409 response shows "Extraction failed" and the server message.
  - Card: Accept sends `PATCH /conventions/c1` with `{ decision: 'accepted' }`; clicking Accept on an accepted card sends `pending`; editing the rule sends `{ rule }`; the evidence link `href` is `https://github.com/acme/payments-api/blob/main/src/a.ts#L3-L5`.
  - View with two accepted and one rejected: `Create skill` opens the modal whose body contains both accepted rules and not the rejected one; with none accepted the button is disabled.
  - Modal: name `repo-conventions` already in `GET /skills` → error and "Use repo-conventions-2"; Create posts `type: 'convention'`, `source: 'extracted'`, no `enabled` field, and the edited body.
- [ ] Run `pnpm exec vitest run "src/app/repos/[repoId]/conventions"` → FAIL.
- [ ] Implement the components and messages.
- [ ] Run → PASS; `pnpm typecheck`, `pnpm lint`, `pnpm test` in `client/`.

### Task 7: API Contract Reviewer materials and PR text

**Files:**
- Create: `docs/skills/api-contract-reviewer/agent-prompt.md`, `breaking-change.md`, `response-schema.md`, `semver-discipline.md`, `deprecation-policy.md`
- Create: `specs/conventions/pr-description.md`

Each skill file has frontmatter (`name`, `description`, `type: security`) the import parser accepts, an imperative description ("Flag any …"), the rule, and a "Good / Bad" example pair. `deprecation-policy.md` is the one to bring in through Import. `pr-description.md` covers what was built, how to verify (the five demo steps), the one-sentence answer on why code picks the files, and a placeholder table for the owner's "without skills / with skills" experiment and video link.

- [ ] Write the files.
- [ ] Verify each skill file parses: a throwaway vitest call of `parseSkillMarkdown` on the four files returns no `frontmatter_broken` / `name_missing` / `description_missing` warnings.

### Task 8: End-to-end verification

- [ ] `cd server && pnpm db:migrate` against the dev database (new columns are additive).
- [ ] `pnpm typecheck` and `pnpm test` in `server/` and `client/`; rerun `*.it.test.ts` separately if more than one file is skipped.
- [ ] Start the stack and walk the demo in the browser: run extraction on an indexed repo, accept two, reject one, create the skill, confirm it appears on Skills as `convention` · `Extracted`, link it to an agent. A real model call needs the owner's API key; if none is configured, report that step as not verified.
- [ ] Run the `pr-self-review` skill on the branch diff.
