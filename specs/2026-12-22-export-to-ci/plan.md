# Export to CI Implementation Plan

**Goal:** агент експортується у репозиторій, рев'юить там кожен PR через GitHub Actions, а DevDigest показує ці запуски.
**Spec:** none - requirements from the owner's request, 2026-12-22
**Execution mode:** multi-agent (chosen by the owner, 2026-12-22)
**Architecture:** новий пакет `agent-runner/` (його бандл лежить у цільовому репо) запускає `reviewer-core`; модуль `server/src/modules/ci/` генерує файли, відкриває PR і сам забирає артефакти; у `client/` - wizard, вкладка CI, сторінка CI Runs. Спільне - лише `contracts/eval-ci.ts`.
**Принцип власника:** найпростіша реалізація. Чого немає в плані - не додавати.

## Requirements
| ID | Requirement | Tasks |
|---|---|---|
| R-1 | Конфігурація агента в `.devdigest/agents/<slug>.yaml`; студія й runner - одна Zod-схема | 1, 3, 8 |
| R-2 | Trace: версія manifest, модель, залежності, commit SHA | 1, 3, 5, 10 |
| R-3 | «Add to CI» → wizard Target, Preview, Configure, Install | 11, 13 |
| R-4 | Target: GitHub Actions; інші цілі лише з реальним генератором | 8, 11 |
| R-5 | Preview: manifest, skills, `.devdigest/memory.jsonl`, редагований workflow | 8, 9, 11 |
| R-6 | Configure: opened, synchronize, опційно reopened; review / PR comment / exit code; секрети; примітка про merge | 4, 8, 11 |
| R-7 | Install: PR або zip | 7, 9, 11 |
| R-8 | Гілка `devdigest/ci` і PR, ніколи напряму в main | 7, 9 |
| R-9 | Workflow запускає збандлений runner із цільового репо | 2, 5, 8 |
| R-10 | CI Runs: репо, PR, агент, verdict, знахідки, вартість, тривалість, посилання на job | 1, 6, 10, 12 |
| R-11 | Вкладка CI: інсталяції, версія workflow, історія, «Fail CI on» | 6, 10, 13 |
| R-12 | Не чіпаємо сервіс мультипрогонів і PR-стрічку | усі |
| R-13 | Ingest пише `agent_runs`, `source='ci'`, лише з перевіреного каналу | 6, 10 |
| R-14 | `GITHUB_TOKEN`: лише `contents: read` і за потреби `pull-requests: write` | 8 |
| R-15 | `OPENROUTER_API_KEY` лише в Actions Secrets; wizard не читає значення | 3, 4, 7, 9, 11 |
| R-16 | Лише `pull_request`; обмеження fork не обходимо | 8, 9 |
| R-17 | Дані PR недовірені, не стають командами | 3, 4, 8 |
| R-18 | Зовнішні actions за повним commit SHA | 5, 8 |
| R-19 | Артефакт без секретів; ingest звіряє схему, SHA, repository id, автентичність | 1, 3, 7, 10 |
| R-20 | Runner: diff → `reviewer-core` + grounding → результат; «Fail CI on» → червоний check | 3, 4 |
| R-21 | Наскрізна перевірка на форку demo-репозиторію | Verification |

## Decisions
Власник, 2026-12-22:
- Runner, manifest, skills - із **base-гілки**; diff - лише дані. Залишковий ризик (автор із write міняє workflow) документуємо, радимо CODEOWNERS і ключ із лімітом.
- Ingest - pull власним токеном DevDigest; вхідного endpoint немає.
- CI-рядки `agent_runs` без `pr_id`; `reviews`/`findings` не пишемо, лише лічильники. Worktree A мержиться першим.
- Manifest має версії схеми, агента, skills і hash. Repo intelligence, Project Context, intent не переносяться, wizard це каже.
- Один workflow і check на репо: runner виконує всіх агентів, у CI Runs рядок на агента; події й публікація спільні для репо.
- Rec-1: завжди `COMMENT`, ніколи `REQUEST_CHANGES`/`APPROVE`; merge блокує required check.
- Rec-2: артефакт без текстів знахідок; з текстів помилок прибираємо лише два наші ключі.
- Rec-3: одна публікація на запуск із розділом на агента.
- YAML правлено руками → Configure заблоковано, є «Скинути мої правки». Запуск без артефакта не показуємо. Агента з CI прибирають видаленням його YAML у репо. Завеликий diff → червоний check. Нових тестів немає.
- Код `agent-runner` у remote `upstream` не відкривати.

Припущення **планувальника**, власник їх окремо не підтверджував:
- П-1. Правлений workflow зберігається; експорт іншого агента в те саме репо починає з нього.
- П-2. Стан інсталяції - з бази: є запуски → `active`, інакше `pr_open` або `manual`.
- П-3. «Історія» - останні 10 CI-запусків агента. «Update CI config» відкриває той самий wizard.
- П-4. Verdict: gate спрацював → `request_changes`, інакше `comment`; `failed` - рев'ю не завершено.
- П-5. Slug фіксується при першому експорті. Розбіжність hash runner записує, але не падає.

### Amendments after review (2026-12-22)
Діють замість тексту задач, де вони розходяться.

| # | Що змінено | Хто вирішив |
|---|---|---|
| A-1 | Skills лежать у `.devdigest/skills/<agent-slug>/<skill-slug>.md`, а не в спільній теці (Tasks 3, 8) | власник |
| A-2 | Runner має власний ліміт 12 хвилин на весь запуск: агенти, що не встигли, - `failed` із причиною; артефакт і публікація виходять завжди (Tasks 3, 4) | власник |
| A-3 | Refresh читає 100 останніх завершених запусків репозиторію одним запитом, а не 20 (Tasks 7, 10) | власник |
| A-4 | Видалені й бінарні файли runner не рев'юїть і не згадує: для них є інші інструменти | власник |
| A-5 | «Not installed yet» завершується зеленим лише для PR в основну гілку; для інших гілок - exit 1 (Task 8) | основна сесія, показано власнику |
| A-6 | Правлений workflow приймається, лише коли `pull_request` - єдиний тригер (Task 8) | основна сесія, показано власнику |
| A-7 | Парсер diff не лише перенесено (Task 2), а й виправлено: рядки `+++`/`---` усередині hunk, імена в лапках git, пробіли в іменах; `grounding.ts` і `reduce.ts` розуміють ті самі імена. Без цього автор PR міг сховати знахідку від gate. Діє й для локальних рев'ю | основна сесія за знахідками рев'ю, показано власнику |

## Modules affected
| Module | What changes |
|---|---|
| `agent-runner/` | новий npm-пакет, `dist/index.cjs` у git |
| `reviewer-core/` | сюди переїжджає `parseUnifiedDiff` |
| `server/` | модуль `ci`, адаптери, 2 таблиці, міграція |
| `client/` | wizard, вкладка CI, `/ci-runs` |
| `vendor/shared` ×2 | `contracts/eval-ci.ts` |

## Skills the implementer will apply
| Skill | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| `onion-architecture` | `server/src/**`, `reviewer-core/src/**` | 1. Сервіси беруть вузький `CiDeps` із `ports.ts`, не імпортують container, repository, db, fastify, schemas. 2. У `domain/**` з npm лише `zod`; `yaml` - у `files.ts`. 3. Репозиторії й адаптери створює лише `container.ts`; порти адаптерів - у `platform/ports.ts`. | yes (лінія 2A) |
| `drizzle-orm-patterns`, `postgresql-table-design` | `db/schema/ci.ts`, `ci/repository.ts` | 4. Один CI-запуск - одна транзакція; повтор гасить `onConflictDoNothing` на унікальному індексі; FK мають індекс. | no |
| `fastify-best-practices`, `zod` | `ci/{routes,schemas}.ts`, контракт | 5. Маршрут має схеми params/body/response; типи - `z.infer`; зовнішні дані - `safeParse`. | no |
| `security` | runner, workflow, ingest | 6. Stdout і тексти помилок не містять тексту PR чи моделі. 7. Дані артефакта недовірені: URL і repo - лише з відповіді API. | no |
| `frontend-ui-architecture` | `client/src/**` | 8. Wizard приватний для `CiTab`; спільне для двох маршрутів - у `components/ci/`. 9. Дані лише через `lib/hooks/ci.ts`, тексти - next-intl. | yes (лінія 2B) |
| `react-best-practices`, `next-best-practices` | `client/src/**` | 10. Похідне рахувати в рендері, не `useEffect` + `setState`; `page.tsx` тонка, без `'use client'`. | no |

## INSIGHTS applied
- `INSIGHTS.md` «Новий пакет у корені невидимий для субагентів» → Task 2 вносить його у всі списки.
- `server/INSIGHTS.md` «Порту бракує поля…» → розширюємо `platform/ports.ts`; «Звичайне рев'ю не має дедлайну» → `deadlineMs`; «POST без тіла» → refresh без схеми body.
- `client/INSIGHTS.md` «Новий верхній маршрут сам обгортає себе в `AppShell`» → `CiRunsLayout`; «Глобальний `MutationCache.onError`» → `INLINE_ERROR_META`; «UI-кит не проходить WCAG» → дрібний текст `--text-secondary`.

## Global Constraints
- **Нових тестів не пишемо, і у fix-режимі теж.** Рішення власника; у цьому плані воно скасовує правила implementer'а «write the failing test first» і «write the test that fails on it first». Звіт натомість описує, чим перевірено. Наявний тест, що впав через навмисну зміну, адаптувати мінімально й назвати; не видаляти й не послаблювати.
- Typecheck, lint, `check-layers` (0 нових), `check-shared-sync` і наявні тести обов'язкові.
- **Без commit, push і PR.** Живий експорт запускає власник. Мережа - лише `npm install` (Task 2) і `git ls-remote` (Task 8).
- Не чіпати: `server/src/modules/{reviews,pulls}/**`, `client/src/app/repos/**`, інші файли `vendor/shared`, `vendor/ui/**` (крім одного пункту `nav.ts`). Міграції лише генеруються.
- **API** (схеми - `contracts/eval-ci.ts`; помилки - наявний конверт `{ error: { code, message } }`):

| Route | Body | 200 | Помилки |
|---|---|---|---|
| `POST /agents/:id/ci/preview` | `CiPreviewInput`; `settings: null` = збережені або типові | `CiPreview` | 404; 422 `ci_provider_unsupported` |
| `POST /agents/:id/ci/export` | `CiExportInput`; `workflow_yaml: null` = згенерувати | `CiExport` | 404; 422 `ci_provider_unsupported`, `ci_workflow_invalid`, `ci_token_permission`; 502 |
| `GET /agents/:id/ci` | - | `AgentCi`, до 10 запусків | 404 |
| `GET /ci/runs` | - | `CiRunList`, 100 найновіших | - |
| `POST /ci/runs/refresh` | без тіла | `CiRefreshResult`; збій репо - в `errors` | - |

## Execution
| Wave | Lane | Tasks (at most 5) | Files only this lane changes | Starts when |
|---|---|---|---|---|
| 1 | A | 1-5 | `eval-ci.ts` ×2, `scripts/**`, `agent-runner/**`, `reviewer-core/**`, `server/src/platform/diff-parser.ts`, `.claude/**`, `.github/**`, `.gitattributes`, `CLAUDE.md` | - |
| 2 | A | 6-10 | решта `server/**` | хвиля 1 DONE, typecheck `server` і `client` зелений |
| 2 | B | 11-13 | `client/**`, крім `vendor/shared` | так само |

**Жорсткі ліміти, сильніші за skill `implement`:**
- Не більше **5 implementer'ів**: 3 пишуть, 2 лише на виправлення. `PARTIAL` продовжує той самий агент у своїй сесії (`SendMessage`). Не вміщується - спитати власника, що скоротити.
- Червоний `run-checks` **до** рев'ю повертається тому самому implementer'у й fix-субагента не витрачає.
- **Не більше двох fix-раундів, по одному субагенту.** Відкрите після другого - власнику.

**Після хвилі 2, у такому порядку:**
1. `node scripts/run-checks.mjs --it`.
2. Паралельно: `architecture-reviewer`; `/code-review low`; рев'ю безпеки (workflow, `agent-runner/src`, ingest); браузер і живий GitHub із власником.
3. Один спільний список → fix-раунд 1 → `run-checks` → повторна перевірка тими, хто мав знахідки (тестів немає, тож без винятків) → за потреби раунд 2.
4. `plan-verifier` - останнім, на остаточному коді.

`test-writer` сюди не входить: власник вирішить після живої перевірки.

## Tasks

### Task 1: CI-контракти
**Module:** `vendor/shared` ×2 · **Skills:** `zod` · **Covers:** R-1, R-2, R-10, R-19
**Files:**
- Modify: `server/src/vendor/shared/contracts/eval-ci.ts` (замінити секцію «Export-to-CI + CI Runs», решту лишити)
- Modify: `client/src/vendor/shared/contracts/eval-ci.ts` (побайтово рівний серверному)
- Modify: `scripts/shared-sync-baseline.json` (лише через `--update-baseline`)

**Produces:** рівно цей текст, від нього залежать обидві лінії хвилі 2:
```ts
// imports: Conformance, CiFailOn from './knowledge.js'; RunTrace from './trace.js'
export const CI_BRANCH = 'devdigest/ci';
export const CI_WORKFLOW_PATH = '.github/workflows/devdigest-review.yml';
export const CI_RUNNER_PATH = '.devdigest/runner/index.cjs';
export const CI_ARTIFACT_NAME = 'devdigest-result'; // file: devdigest-result.json
export const CiTarget = z.enum(['gha', 'circle', 'jenkins', 'cli']);
export const CiTrigger = z.enum(['opened', 'synchronize', 'reopened']);
export const CiPostAs = z.enum(['github_review', 'pr_comment', 'none']);
export const CiSlug = z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const Sha40 = z.string().regex(/^[0-9a-f]{40}$/);
const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const Int = z.number().int();
const Count = Int.nonnegative();
export const CiSkillRef = z.object({ slug: CiSlug, version: Int.positive() }).strict();

export const AgentManifest = z.object({
  schema_version: z.literal(1), slug: CiSlug, name: z.string().min(1).max(200), agent_version: Int.positive(),
  provider: z.literal('openrouter'), model: z.string().min(1), system_prompt: z.string(),
  skills: z.array(CiSkillRef), strategy: z.enum(['auto', 'single-pass', 'map-reduce']),
  ci_fail_on: CiFailOn, content_hash: Sha256,
}).strict();
/** sha256 of this text = content_hash. skillTexts: file contents in manifest order. */
export function manifestHashInput(m: Omit<AgentManifest, 'content_hash'>, skillTexts: string[]): string {
  return JSON.stringify([m.schema_version, m.slug, m.name, m.agent_version, m.provider, m.model, m.system_prompt,
    m.skills.map((s) => [s.slug, s.version]), m.strategy, m.ci_fail_on, skillTexts]);
}

export const CiRunStatus = z.enum(['succeeded', 'no_findings', 'failed']);
export const CiVerdict = z.enum(['comment', 'request_changes']);
export const CiRunner = z.object({ version: z.string().max(50), node: z.string().max(50),
  dependencies: z.record(z.string().max(50)) }).strict();
export const CiAgentResult = z.object({
  slug: CiSlug, name: z.string().max(200),
  manifest_schema_version: Int.nullable(), agent_version: Int.nullable(),
  content_hash: Sha256.nullable(), content_hash_matches: z.boolean().nullable(),
  skills: z.array(CiSkillRef).max(100), model: z.string().max(200).nullable(),
  status: CiRunStatus, error: z.string().max(500).nullable(), verdict: CiVerdict.nullable(),
  critical: Count, warning: Count, suggestion: Count, blockers: Count,
  score: Int.nullable(), grounding: z.string().max(50).nullable(),
  tokens_in: Count, tokens_out: Count, cost_usd: z.number().nonnegative().nullable(), duration_ms: Count,
}).strict();
export const CiResultArtifact = z.object({
  schema_version: z.literal(1), runner: CiRunner,
  repository_id: Int.positive(), repository: z.string().max(200),
  pr_number: Int.positive(), head_sha: Sha40, base_sha: Sha40,
  github_run_id: z.string().regex(/^\d{1,20}$/), run_attempt: Int.positive(),
  agents: z.array(CiAgentResult).max(50),
}).strict();
/** Stored in run_traces.trace; trace.ts itself does not change. */
export const CiRunTrace = RunTrace.extend({ ci: z.object({
  manifest_schema_version: Int.nullable(), agent_version: Int.nullable(),
  content_hash: z.string().nullable(), content_hash_matches: z.boolean().nullable(),
  skills: z.array(CiSkillRef), runner: CiRunner, repository: z.string(), head_sha: z.string(),
  base_sha: z.string(), github_run_id: z.string(), run_attempt: Int, github_url: z.string(),
}) });

export const CiFile = z.object({ path: z.string(), contents: z.string(), editable: z.boolean() });
export const CiSettings = z.object({ triggers: z.array(CiTrigger).min(1).max(3), post_as: CiPostAs });
export const CiPreviewInput = z.object({ repo_id: z.string().uuid(), settings: CiSettings.nullable() });
export const CiPreview = z.object({
  repo: z.string(), slug: CiSlug, files: z.array(CiFile),
  runner: z.object({ path: z.string(), size_bytes: Count, sha256: z.string() }),
  settings: CiSettings, workflow_edited: z.boolean(),
  secret_status: z.enum(['set', 'not_set', 'unknown']), secrets_url: z.string(),
});
export const CiExportInput = CiSettings.extend({
  repo_id: z.string().uuid(), action: z.enum(['open_pr', 'zip']),
  workflow_yaml: z.string().min(1).max(64_000).nullable(),
});
export const CiRun = z.object({
  id: z.string(), repo: z.string(), pr_number: Int,
  agent_id: z.string().nullable(), agent: z.string(), agent_version: Int.nullable(),
  status: CiRunStatus, verdict: CiVerdict.nullable(), error: z.string().nullable(),
  critical: Count, warning: Count, suggestion: Count, cost_usd: z.number().nullable(), duration_ms: Count,
  head_sha: z.string(), github_url: z.string(), ran_at: z.string(),
});
export const CiInstallation = z.object({
  id: z.string(), agent_id: z.string(), repo_id: z.string().nullable(), repo: z.string(), slug: CiSlug,
  target_type: CiTarget, status: z.enum(['pr_open', 'manual', 'active']),
  agent_version: Int, workflow_version: Int,
  pr_url: z.string().nullable(), installed_at: z.string(), last_run: CiRun.nullable(),
});
export const CiExport = z.object({ installation: CiInstallation, pr_url: z.string().nullable(),
  zip_name: z.string().nullable(), zip_base64: z.string().nullable() });
export const AgentCi = z.object({ installations: z.array(CiInstallation), runs: z.array(CiRun) });
export const CiRunList = z.object({ runs: z.array(CiRun) });
export const CiRefreshResult = z.object({ added: Count,
  errors: z.array(z.object({ repo: z.string(), message: z.string() })) });
```
- [x] Внести контракт, для кожної схеми - `export type X = z.infer<typeof X>`; старі CI-схеми прибрати; скопіювати файл у клієнт
- [x] `node scripts/check-shared-sync.mjs --update-baseline`; у diff baseline зникає лише `contracts/eval-ci.ts`
- [x] `pnpm typecheck` у `server` і `client`; `node scripts/check-shared-sync.mjs` -> без помилок

### Task 2: Каркас `agent-runner` і спільний парсер diff
**Module:** `agent-runner/`, `reviewer-core/`, корінь · **Skills:** `onion-architecture` · **Covers:** R-9
**Files:**
- Create: `agent-runner/{package.json,package-lock.json,tsconfig.json,CLAUDE.md}`, `reviewer-core/src/diff.ts`
- Modify: `reviewer-core/src/index.ts`, `server/src/platform/diff-parser.ts` (тонкий реекспорт, як `platform/grounding.ts`), `scripts/run-checks.mjs`, `.claude/hooks/agent-guard.mjs` (`RUN_FOLDERS.lint`), `.claude/skills/pr-self-review/routing.json` (`typescript-expert`), `CLAUDE.md` (карта)

**Produces:** пакет зі скриптами `typecheck`, `build`; `parseUnifiedDiff(raw: string): UnifiedDiff` з `@devdigest/reviewer-core`.

- [x] Перенести `parseUnifiedDiff` без зміни поведінки
- [x] Пакет: ESM, npm, `private`; deps `yaml`, `zod` (^3, як у `reviewer-core`), dev `esbuild`, `typescript`, `@types/node`; `tsconfig` за зразком `reviewer-core/tsconfig.json` + alias `@devdigest/reviewer-core`
- [x] `run-checks`: пакет у `PACKAGES`, лише typecheck (як `e2e`); зміна `reviewer-core` вибирає і його
- [x] `npm run typecheck` в `agent-runner`; `pnpm exec vitest run test/grounding.test.ts test/eval-domain.test.ts` у `server`; з кореня `node --test scripts/run-checks.test.mjs .claude/hooks/agent-guard.test.mjs` -> зелені

### Task 3: Runner - рев'ю і результат
**Module:** `agent-runner/` · **Skills:** `security`, `zod` · **Covers:** R-1, R-2, R-15, R-17, R-19, R-20
**Files:** Create: `agent-runner/src/{index,event,manifests,github,review,result}.ts`
**Consumes:** з `@devdigest/reviewer-core`: `reviewPullRequest`, `parseUnifiedDiff`, `gateTriggered`, `countBlockers`, `OpenRouterProvider`, `wrapUntrusted`; з `@devdigest/shared`: `AgentManifest`, `manifestHashInput`, `CiResultArtifact`.
**Produces:** на агента `{ failOn, review: Review | null, result: CiAgentResult }`; `UnifiedDiff`; `devdigest-result.json` у робочій теці.

- [x] `event.ts`: файл `GITHUB_EVENT_PATH` через Zod (номер, title, body, автор, `head.sha`, `base.sha`, `repository.id`, `full_name`), `GITHUB_RUN_ID`, `GITHUB_RUN_ATTEMPT`. Подія не `pull_request` -> помилка
- [x] `manifests.ts`: `.devdigest/agents/*.yaml` за абеткою, `slug` = ім'я файла; skills `.devdigest/skills/<slug>.md` ідуть у prompt як є. Hash рахувати самому; розбіжність -> `content_hash_matches: false` і попередження. Битий manifest чи відсутній skill -> цей агент `failed`, решта працює; ім'я файла не є slug -> помилка всього запуску. Агентів немає -> notice, exit 0
- [x] `github.ts`: `fetch` до `GITHUB_API_URL`, тайм-аут 30 с. Diff: `GET /repos/{repo}/compare/{base_sha}...{head_sha}`, `Accept: application/vnd.github.diff`; секції `.devdigest/runner/` прибрати до парсингу. Помилка (також 406 «завеликий») -> усі агенти `failed` із причиною
- [x] `review.ts`: агенти по черзі; `new OpenRouterProvider(key, { deadlineMs: 180_000 })`; `task` - копія `taskLine` з `server/src/modules/reviews/helpers.ts`; `prDescription` - тіло PR. Порожній diff -> `no_findings` без моделі. Немає ключа, помилка, тайм-аут -> `failed`, `verdict: null`. Verdict за П-4 через `gateTriggered`
- [x] `result.ts`: `CiResultArtifact.parse` перед записом. Тексти помилок: замінити значення двох ключів, прибрати переноси рядків і `::`, обрізати до 500
- [x] `npm run typecheck` -> без помилок

### Task 4: Runner - публікація і exit code
**Module:** `agent-runner/` · **Skills:** `security` · **Covers:** R-6, R-15, R-17, R-20
**Files:** Create: `agent-runner/src/publish.ts`; Modify: `agent-runner/src/{index,github}.ts`
**Consumes:** результат Task 3; `toReviewPayload(review, { failOn, diff, title })`; env `DEVDIGEST_POST_AS` (`CiPostAs`).

- [x] Тіло: маркер `<!-- devdigest-review -->`, підсумок gate, розділ на агента. Є знахідки -> `body` і `comments` із `toReviewPayload`; немає -> власний текст (його заголовок «Approved» не брати); `failed` -> причина. До 60 000 символів
- [x] `github_review`: `POST /pulls/{n}/reviews`, `commit_id = head_sha`, завжди `event: 'COMMENT'`; на 422 один повтор без `comments`. `pr_comment`: оновити свій коментар (маркер **і** автор `github-actions[bot]`) або створити. `none`: нічого
- [x] В усіх режимах те саме тіло - у файл `GITHUB_STEP_SUMMARY`. У stdout лише slug, статус, лічильники, очищена помилка
- [x] Порядок: артефакт -> публікація -> exit code. **Exit 1**, якщо gate спрацював у будь-кого, хтось `failed`, публікація не вдалася або стався неочікуваний виняток
- [x] `npm run typecheck` -> без помилок

### Task 5: Бандл runner'а
**Module:** `agent-runner/`, корінь · **Skills:** `security` · **Covers:** R-2, R-9, R-18
**Files:**
- Create: `agent-runner/build.mjs`, `.github/workflows/agent-runner.yml`
- Generate: `agent-runner/dist/index.cjs` via `npm run build`
- Modify: `.gitattributes` (`agent-runner/dist/index.cjs text eol=lf linguist-generated`)

- [x] esbuild: `platform: node`, `target: node20`, `format: cjs`, один файл, без мініфікації (власник читає PR), один екземпляр `zod`. Через `define` вшити версії runner'а, `openai`, `zod`, `yaml` -> `CiRunner`; `node` - `process.version`
- [x] Workflow за зразком `reviewer-core.yml`: шляхи `agent-runner/**`, `reviewer-core/**`, `server/src/vendor/shared/**`; `npm ci` в обох пакетах, typecheck, build, `git diff --exit-code -- dist`
- [x] Ручна перевірка в тимчасовій теці з `package.json` `{"type":"module"}`, одним manifest і файлом події, без ключа, `GITHUB_API_URL=http://127.0.0.1:9`: `node <шлях>/index.cjs` -> exit 1, у JSON агент `failed`, у лозі немає тексту PR. Вивід - у звіт
- [x] Повторний `npm run build` не змінює `dist` (`git hash-object`)

### Task 6: Таблиці CI
**Module:** `server/` · **Skills:** `drizzle-orm-patterns`, `postgresql-table-design` · **Covers:** R-10, R-11, R-13
**Files:** Modify: `server/src/db/schema/ci.ts`; Generate: `server/src/db/migrations/**` via `pnpm db:generate`

Обидві таблиці досі ніхто не писав, тож `NOT NULL` без default безпечні.
- [x] `ci_installations`, `NOT NULL`: `workspace_id` (FK cascade), `slug`, `agent_version`, `workflow_version`, `triggers` jsonb `string[]`, `post_as`, `workflow_yaml`, `workflow_edited` (default false); nullable: `repo_id` (FK `repos`, set null), `pr_url`. Unique `(agent_id, repo)`, `(workspace_id, repo, slug)`
- [x] `ci_runs`, `NOT NULL`: `workspace_id` (FK cascade), `repo`, `agent_slug`, `agent_name`, `head_sha`, `github_run_id` text, `run_attempt`, `duration_ms`, `critical`/`warning`/`suggestion` (default 0) і наявні `pr_number`, `ran_at`, `status`, `github_url`; nullable: `agent_id` (FK `agents`, set null), `agent_run_id` (FK `agent_runs`, set null), `agent_version`, `verdict`, `error`. Наявні `findings_count` і `source` прибрати. Unique `(workspace_id, repo, github_run_id, run_attempt, agent_slug)`; індекс `(workspace_id, ran_at)`
- [x] Індекс на кожну FK-колонку. `agent_runs` не міняти
- [x] `pnpm db:generate` -> SQL лише про ці дві таблиці; `pnpm typecheck` -> без помилок

### Task 7: GitHub, бандл і zip для сервера
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** R-7, R-8, R-15, R-19
**Files:**
- Modify: `server/src/platform/ports.ts`, `server/src/adapters/github/octokit.ts`, `server/src/container.ts`
- Create: `server/src/adapters/ci/runner-bundle.ts`, `server/src/platform/zip-writer.ts`

**Produces:** у `container.ts` - `ciGitHub(): Promise<CiGitHub>` (той самий Octokit) і `runnerBundle`, обидва з override; і:
```ts
export interface CiWorkflowRun { id: string; attempt: number; event: string; path: string; headSha: string;
  repositoryId: number; htmlUrl: string; createdAt: string; pullNumbers: number[] }
export interface CiArtifactRef { id: number; name: string; sizeBytes: number; digest: string | null; expired: boolean; createdAt: string }
export interface CiGitHub {
  findOpenPr(repo: RepoRef, branch: string): Promise<{ url: string } | null>;
  /** fresh: build on `base` and move the branch there, whatever it held. */
  commitFiles(repo: RepoRef, payload: CommitFilesPayload & { fresh?: boolean }): Promise<{ branch: string }>;
  openPullRequest(repo: RepoRef, payload: OpenPrPayload): Promise<{ url: string }>;
  repoSecretStatus(repo: RepoRef, name: string): Promise<'set' | 'not_set' | 'unknown'>;
  listWorkflowRuns(repo: RepoRef, workflowFile: string, limit: number): Promise<CiWorkflowRun[]>;
  listArtifacts(repo: RepoRef, runId: string): Promise<CiArtifactRef[]>;
  downloadArtifact(repo: RepoRef, artifactId: number): Promise<Buffer>;
  pullNumbersForCommit(repo: RepoRef, sha: string): Promise<number[]>;
}
export interface RunnerBundle { read(): Promise<{ contents: string; sizeBytes: number; sha256: string } | null> }
export function writeZip(files: { path: string; contents: string }[]): Buffer // zip-writer.ts
```
- [x] Методи `OctokitGitHubClient` - через наявні `read`/`write` (записи раз). `fresh`: батьківський коміт - із base, наявна гілка оновлюється
- [x] `repoSecretStatus`: 200 -> `set`, 404 -> `not_set`, інше -> `unknown`. `listWorkflowRuns`: `event=pull_request`, `status=completed`; 404 -> `[]`; `path` без частини після `@`
- [x] `runner-bundle.ts` читає `agent-runner/dist/index.cjs` відносно `import.meta.url`, немає -> `null`. `writeZip`: метод «stored», CRC із `node:zlib`; прочитати результат через `zip-reader.ts`, вивід - у звіт
- [x] `pnpm typecheck`; `pnpm exec vitest run test/external-calls.test.ts` -> зелені

### Task 8: Домен експорту
**Module:** `server/` · **Skills:** `onion-architecture`, `security` · **Covers:** R-1, R-4, R-5, R-6, R-9, R-14, R-16, R-17, R-18
**Files:** Create: `server/src/modules/ci/domain/{types,slug,manifest,workflow}.ts`, `server/src/modules/ci/files.ts`
**Consumes:** `AgentManifest`, `manifestHashInput`, `CiSettings`, `CI_*` з `@devdigest/shared`.
**Produces:** `domain/workflow.ts`: `generateWorkflow(settings): string`, `WORKFLOW_VERSION = 1`; `files.ts`: `buildCiFiles({ agent, skills, slug, settings }): CiFile[]`, `checkWorkflow(yaml): string | null` (причина відмови).

- [x] `slug.ts`: латиниця, цифри, дефіс; порожньо (кирилиця) -> `agent-<8 символів id>` / `skill-<…>`; зайнятий -> `-2`, `-3`
- [x] `manifest.ts`: лише skills, увімкнені і в зв'язку, і самі. Файл skill = `### Skill: <name> (<type>, v<version>)\n<description>\n\n<body.trim()>\n` (копія `formatSkillBlock`). `\r\n` -> `\n` у prompt і skills **до** hash
- [x] `files.ts`: sha256 - `node:crypto`; YAML - пакетом `yaml`, перед видачею `AgentManifest.parse` розібраного тексту. `memory.jsonl` = один `\n` (порожній вміст GitHub може не прийняти). `editable: true` лише у workflow. `checkWorkflow`: YAML - об'єкт з `on` і `jobs`, у тексті немає `pull_request_target`
- [x] `workflow.ts` генерує рівно це; `types` і `DEVDIGEST_POST_AS` - із settings, при `none` рядка `pull-requests` немає:
```yaml
# devdigest-workflow: v1
name: DevDigest Review
on:
  pull_request:
    types: [opened, synchronize]
permissions:
  contents: read
  pull-requests: write
jobs:
  devdigest-review:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      # Runner, agents and skills come from the base branch; the pull request is data only.
      - uses: actions/checkout@<40-char SHA> # vX.Y.Z
        with:
          ref: ${{ github.event.pull_request.base.ref }}
          sparse-checkout: .devdigest
          persist-credentials: false
      - name: Review
        run: |
          if [ ! -f .devdigest/runner/index.cjs ]; then
            echo "::notice::DevDigest is not installed in the base branch yet"
            exit 0
          fi
          node .devdigest/runner/index.cjs
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
          GITHUB_TOKEN: ${{ github.token }}
          DEVDIGEST_POST_AS: github_review
      - uses: actions/upload-artifact@<40-char SHA> # vX.Y.Z
        if: always()
        with:
          name: devdigest-result
          path: devdigest-result.json
          if-no-files-found: ignore
```
- [x] SHA: `git ls-remote --tags https://github.com/actions/<repo>` -> commit (рядок `^{}`, якщо є) останнього стабільного релізу; вивід - у звіт. Немає мережі -> `BLOCKED`, SHA не вигадувати
- [x] `pnpm typecheck`; `check-layers` -> 0 нових

### Task 9: Preview і export
**Module:** `server/` · **Skills:** `onion-architecture`, `fastify-best-practices` · **Covers:** R-5, R-7, R-8, R-15, R-16
**Files:**
- Create: `server/src/modules/ci/{ports,export-service,repository,schemas,routes}.ts`
- Modify: `server/src/modules/index.ts`, `server/src/container.ts` (`ciRepo`)

**Consumes:** `buildCiFiles`, `generateWorkflow`, `checkWorkflow`, `CiGitHub`, `RunnerBundle`, `writeZip`. `CiRepository` сам читає `agents`, `agent_skills`, `skills`, `repos` (зразок - `modules/eval/repository.ts`).
**Produces:** два маршрути `/agents/:id/ci/{preview,export}`; `CiDeps`, порт `CiRepo`.

- [x] Preview: агент і репо - в межах workspace; provider не `openrouter` -> 422. `settings: null` -> з найновішої інсталяції цього **репо**, інакше `opened, synchronize` + `github_review`; якщо вона `workflow_edited`, віддати її YAML (П-1). Передані settings -> завжди згенерований. Бандл - лише в `runner`, не в `files`. Немає токена -> `secret_status: 'unknown'`
- [x] Export: YAML проходить `checkWorkflow`; `workflow_edited` = відрізняється від згенерованого. Немає бандла -> `ConfigError` із командою збірки
- [x] `open_pr`: `findOpenPr(CI_BRANCH)` -> `commitFiles({ fresh: !openPr, base: repo.defaultBranch })` -> без відкритого PR `openPullRequest` «Add DevDigest CI review». У base не писати ніколи. 403/404 при записі -> `ci_token_permission` із переліком прав (Contents, Workflows, Pull requests: write; classic - `workflow`)
- [x] Тіло PR: файли, секрет, що не переноситься, «check стане required лише після налаштування ruleset», залишковий ризик, порада про CODEOWNERS і ліміт ключа
- [x] `zip`: `writeZip` файлів і runner'а -> base64, `devdigest-ci-<slug>.zip`, `pr_url = null`. Інсталяцію upsert'ити за `(agent_id, repo)` лише після успіху
- [x] `pnpm typecheck`, `pnpm lint`, `check-layers` -> 0 нових

### Task 10: Ingest і читання
**Module:** `server/` · **Skills:** `onion-architecture`, `security`, `drizzle-orm-patterns` · **Covers:** R-2, R-10, R-11, R-13, R-19
**Files:**
- Create: `server/src/modules/ci/{ingest-service,read-service}.ts`, `server/src/modules/ci/domain/verify.ts`
- Modify: `server/src/modules/ci/{ports,repository,schemas,routes}.ts`, `server/CLAUDE.md` (карта)

**Consumes:** `CiGitHub`, `platform/zip-reader.ts`, `CiResultArtifact`, `CiRunTrace`.
**Produces:** `GET /agents/:id/ci`, `GET /ci/runs`, `POST /ci/runs/refresh`.

- [x] Refresh: на кожне репо з інсталяціями - 20 останніх запусків, крім відомих (run, attempt); найновіший артефакт `CI_ARTIFACT_NAME`; немає або `expired` -> мовчки далі. Запуски без артефакта й відхилені (з причиною) сервіс пам'ятає в `Map`, щоб щохвилини не питати GitHub знову. Збій одного репо не зупиняє інші
- [x] **Дев'ять звірок до запису**, кожна у `verify.ts` зі своєю причиною: 1) `event === 'pull_request'`; 2) `path === CI_WORKFLOW_PATH`; 3) архів і файл ≤ 1 МБ; 4) sha256 завантаженого zip = `digest` (немає digest -> відмова); 5) JSON і `CiResultArtifact.safeParse`; 6) `repository_id` = `repositoryId`; 7) `head_sha` = `headSha`; 8) `github_run_id`, `run_attempt`; 9) `pr_number` ∈ `pullNumbers`, інакше ∈ `pullNumbersForCommit(headSha)`. Не пройшло -> нічого не писати, причина в `errors`
- [x] Одна транзакція на запуск: `ci_runs` через `onConflictDoNothing().returning()`; лише для вставлених - `agent_runs` (`source: 'ci'`, `prId: null`, `done`/`failed`, `ranAt` = `createdAt`, лічильники, вартість, `grounding`, `score`, `blockers`) і `run_traces` (`CiRunTrace`; prompt, raw, log порожні), потім `agent_run_id`. `added` = вставлені `ci_runs`
- [x] Агент - за інсталяцією `(workspace, repo, slug)`; немає -> `agent_id: null`, ім'я з артефакта. `github_url` - лише `htmlUrl`. Стан інсталяції - П-2
- [x] `pnpm typecheck`, `pnpm lint`, `check-layers` -> 0 нових

### Task 11: Export Wizard
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices` · **Covers:** R-3, R-4, R-5, R-6, R-7, R-15
**Files:**
- Create: `client/src/lib/hooks/ci.ts`; `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/_components/ExportWizard/{ExportWizard.tsx,TargetStep.tsx,PreviewStep.tsx,ConfigureStep.tsx,InstallStep.tsx,useExportWizard.ts,index.ts}`
- Modify: `client/src/lib/hooks/{index,query-keys}.ts`, `client/messages/en/{ci,settings}.json`

**Consumes:** API з Global Constraints; `import type` з `@devdigest/shared`; `Modal`, `ExportWizardSteps` з `@devdigest/ui`; `useDialogA11y` з `components/eval/`; `useRepos`.
**Produces:** `<ExportWizard agent={Agent} initialRepoId={string | null} onClose={() => void} />`; `useCiPreview`, `useCiExport`, `useAgentCi(agentId)`, `useCiRuns()`, `useCiRefresh()` - `useQuery`, що шле `POST /ci/runs/refresh` щохвилини (`refetchInterval`) й інвалідує списки запусків та `agentCi`.

- [x] **Target:** одна картка GitHub Actions («recommended») і вибір репо з доданих у DevDigest. Provider не `openrouter` -> пояснення, Continue недоступна
- [x] **Preview:** ліворуч «FILES TO CREATE», праворуч вміст; workflow - `Textarea` з міткою «editable»; runner - рядок із розміром і sha256. Примітка, що не переноситься; memory поки порожня
- [x] **Configure:** чипи `pull_request:opened|synchronize|reopened` (мінімум один); `OPENROUTER_API_KEY` set / not set / unknown + `secrets_url`, `GITHUB_TOKEN` ready; Post results as (3 radio); примітки: Fail CI on + required status check; CODEOWNERS і ключ із лімітом; PR із fork і Dependabot отримають червоний check. Зміна -> новий preview. YAML правлено (`workflow_edited` або щойно) -> події й публікація заблоковані, «Скинути мої правки» бере згенерований
- [x] **Install:** «Open a PR with these files» (recommended) або «Copy files as a zip» (base64 -> Blob). Успіх: посилання на PR і кроки «перевір PR → додай секрет → змерж; для форку увімкни Actions». Помилка - у вікні
- [x] `ci.json`: використати наявні ключі; застарілі `blockMerge*` і `publishDialog` прибрати. `settings.json` `apiKeys.githubHint`: Contents, Pull requests, Workflows (read+write); Actions, Secrets, Metadata (read)
- [x] `pnpm typecheck`, `pnpm lint` -> без помилок

### Task 12: Сторінка CI Runs
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices` · **Covers:** R-10
**Files:**
- Create: `client/src/app/ci-runs/{page,layout}.tsx`, `client/src/app/ci-runs/_components/{CiRunsLayout/CiRunsLayout.tsx,CiRunsView/CiRunsView.tsx}`, `client/src/components/ci/CiRunsTable/CiRunsTable.tsx`
- Modify: `client/src/vendor/ui/nav.ts` (група `GLOBAL`, рівно один пункт `{ key: "ci-runs", label: "CI Runs", icon: "Workflow", href: "/ci-runs" }`), `client/eslint.config.mjs` (`ROUTES`)

**Consumes:** `useCiRuns()`, `useCiRefresh()`, `CiRun`; `activeKeyFor` уже знає `/ci-runs`.
**Produces:** `<CiRunsTable runs={CiRun[]} />`.

- [x] Колонки: час, репо, PR (`#n`, короткий SHA), агент (`vN`), verdict, знахідки за severity, вартість (`null` -> «-»), тривалість, статус (для `failed` - ще `error`), «View» -> `github_url` у новій вкладці
- [x] Refresh при відкритті, щохвилини й кнопкою; `errors` - рядком над таблицею, старі дані лишаються. Стани loading, error, empty. Фільтрів немає
- [x] `layout.tsx` -> `CiRunsLayout` з `AppShell` (зразок `app/eval/_components/EvalLayout`)
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run src/components/app-shell` -> зелені

### Task 13: Вкладка CI агента
**Module:** `client/` · **Skills:** `frontend-ui-architecture` · **Covers:** R-3, R-11
**Files:**
- Create: `client/src/app/agents/[id]/_components/AgentEditor/_components/CiTab/{CiTab.tsx,index.ts}`
- Modify: `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts}`, `client/src/app/agents/constants.ts` (`AGENT_TABS`), `client/messages/en/ci.json`

**Consumes:** `useAgentCi`, `ExportWizard`, `CiRunsTable`, `useUpdateAgent`; підписи `agents.config.ciFailOnOptions`.

- [x] Заголовок «CI deployment», бейдж «Active in N repos», «Update CI config» (wizard із репо останньої інсталяції; без інсталяцій кнопки немає), «Add to CI»
- [x] Рядок інсталяції: репо, GitHub Actions, «workflow v1 · agent vN», статус останнього запуску або `pr_open` (посилання) / `manual`, час. Агент новіший за експортований -> підказка оновити CI
- [x] «Fail CI on»: `SelectInput`, зберігає `ci_fail_on` через `useUpdateAgent`; підказка «діє після Update CI config і merge PR»
- [x] Останні запуски - `CiRunsTable`; порожній стан
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run src/app/agents` -> зелені

## Verification
Спершу `cd server && pnpm db:migrate` - на **окремій базі цього worktree** (`DATABASE_URL`), не на спільній dev-базі.

| Command or look | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/run-checks.mjs --it` | root | yes | `RESULT: PASS` |
| R-3 - R-7, R-11, демонстрація: 4 кроки; правка YAML -> блокування -> скидання; zip відкривається | browser | yes | як у Tasks 11, 13 |
| R-8, R-9, R-14, R-16, R-18, інспекція PR експорту | GitHub | no | гілка `devdigest/ci`, main без змін; workflow як у Task 8; check зелений «not installed yet» |
| R-8: другий агент при відкритому PR | GitHub | no | у гілці файли обох агентів |
| R-20, живий PR: чистий; із CRITICAL; без секрету | GitHub | no | зелений; червоний; червоний із причиною |
| R-10, R-13: CI Runs, Refresh двічі | browser, БД | yes | рядок на агента з правильними репо, PR, SHA, посиланням; без дублів; `source='ci'`, `pr_id` null |
| R-1, R-2: YAML у PR; `GET /runs/<agent_run_id>/trace` | GitHub, API | yes | у `ci` - версія manifest, залежності, SHA; у `config` - модель |
| R-15, R-19: лог і артефакт | GitHub | no | ключів і текстів знахідок немає |
| R-17, R-19, аналіз коду | `plan-verifier` | no | рядок коду для кожної з 9 звірок |
| R-12: `git status --short` | root | no | жодного шляху з «Не чіпати» |

R-21 = ці рядки разом. Власник сам переглядає PR, додає секрет, мержить і робить check required.

## Out of scope
CircleCI, Jenkins, CLI; тексти знахідок і trace у CI Runs; фільтри; кнопка видалення агента з CI; наповнення memory; опублікований action; інші провайдери; нові тести.

## Risks
- **Без тестів лишаються:** звірки ingest; exit code (зелений check, коли рев'ю впало); ключі в текстах помилок; повторний експорт, що може стерти файли іншого агента. На них дивляться рев'ю безпеки й `plan-verifier`.
- **Дві міграції 0021** (A і B): спільна база може мовчки пропустити одну. Після merge A власник бере `main` з його міграціями й генерує свою заново; тоді ж ingest має заповнити `agent_runs.agent_name`, яке додає A.
- **Бандл застаріває** після змін `reviewer-core` чи контракту: fix-раунд, що їх чіпає, перезбирає `dist`.

## Open questions
Покаже жива перевірка; старт не блокує:
- чи досить `pull-requests: write` для режиму PR comment; який код дає GitHub без права на workflows; ліміт diff у compare API; версія Node на `ubuntu-latest` (бандл - для 20+);
- чи `repoSecretStatus` відрізняє відсутній секрет від нестачі прав; org-секрети виглядають як `not_set`.

## For reviewers
- **Architecture:** `ci/files.ts` поза `domain/` через `yaml`; `CiGitHub` у `platform/ports.ts`, а не у `vendor/shared`; копії `formatSkillBlock` і `taskLine` свідомі, бо `reviews` не чіпаємо.
- **Security:** workflow (base checkout, права, немає `${{ }}` у `run`); stdout runner'а; дев'ять звірок; недовірений zip; `commitFiles` із `fresh`; правлений користувачем YAML.
