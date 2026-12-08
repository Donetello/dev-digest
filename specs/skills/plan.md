# Skills Lab — план реалізації M1

> **Для агентів-виконавців:** обов'язковий суб-скіл — superpowers:subagent-driven-development (рекомендовано) або superpowers:executing-plans; виконувати по задачах. Кроки — чекбокси `- [ ]`.

**Мета:** серверний модуль `skills` (CRUD + версії з приміткою + Restore) і сторінка Skills «список ліворуч — деталь праворуч» з вкладками Config, Preview, Versions (Evals і Stats — заглушки).

**Архітектура:** новий `server/src/modules/skills/` за onion-архітектурою (`domain → ports → service → repository → schemas → routes`), репозиторій підключається через getter у `container.ts`. Клієнт: хуки в `lib/hooks/skills.ts`, сторінка — `app/skills/_components/SkillsListView` з дочірніми компонентами; стан вибору й вкладки — в URL.

**Стек:** Fastify 5 · Drizzle · Zod · vitest + testcontainers (server) · Next.js 15 · TanStack Query · next-intl · react-markdown + remark-gfm · vitest + Testing Library (client).

**Специфікація:** [spec.md](spec.md) (FR-1…FR-13, FR-15, FR-16 частково) · [ui.md](ui.md) §1–7.

## Глобальні обмеження
- Перед стартом прочитати `INSIGHTS.md` (корінь, `server/`, `client/`). pnpm 10, не 12.
- Міграції лише `cd server && pnpm db:generate`; файли в `src/db/migrations/` не редагувати. Застосування на Windows — див. кореневий `INSIGHTS.md`.
- `vendor/shared` — однакові правки в `server/src/vendor/shared` і `client/src/vendor/shared`; `node scripts/check-shared-sync.mjs` має бути зеленим.
- Ім'я скіла: `^[a-z0-9][a-z0-9-]*$`, ≤ 64, унікальне в workspace. Опис: 1–300. Body: непорожній (після `trim`), ≤ 20 000 символів. Примітка до версії: ≤ 120. Тип: `rubric | convention | security | custom`.
- Нова версія створюється **лише** коли змінився body. Примітки: перша версія — `"Initial version"` (якщо не задано іншої), Restore — `"Restored from v{v}"`.
- Лічильник агентів рахується з `agent_skills` запитом, не зберігається.
- Видимі тексти — лише через `messages/en/skills.json` (next-intl).
- Сервер: `node .claude/skills/onion-architecture/scripts/check-layers.mjs` і `pnpm lint` — нуль нових порушень. Клієнт: `pnpm lint` (межі маршрутів).
- Комітити лише якщо користувач підтвердив коміти по задачах; гілка — не `main`.

## Фокус рев'ю
1. **Два одночасні збереження body** одного скіла → версії `N+1` і `N+2`, без помилки PK у `skill_versions` (блокування рядка `.for('update')`). Тест — Task 4.
2. **Збереження без зміни body** (лише description або той самий body) → версія не росте, рядок у `skill_versions` не з'являється. Тест — Task 2.
3. **Перейменування на зайняте ім'я** → 409 `conflict` з `details.field = 'name'`, а не 500 від unique-індексу. Тест — Tasks 3, 5.
4. **Перехід на інший скіл із незбереженими змінами** → `confirm`; після переходу форма показує значення нового скіла, а не залишки старого. Тест — Task 8.
5. **Перемикач enabled на картці, коли PATCH падає** → перемикач повертається в попередній стан, показується toast. Тест — Task 7.

---

### Task 1: Схема `skill_versions.note` + контракти

**Files:**
- Modify: `server/src/db/schema/skills.ts` — `skillVersions`: `note: text('note')` (nullable)
- Create: нова міграція через `pnpm db:generate`
- Modify: `server/src/vendor/shared/contracts/knowledge.ts` і `client/src/vendor/shared/contracts/knowledge.ts` (ідентично)
- Test: `server/test/contracts.test.ts` (дописати блок)

**Interfaces — Produces** (`@devdigest/shared`):
```ts
SkillSource = z.enum(['manual', 'imported_url', 'imported_file', 'extracted', 'community'])
SkillListItem = Skill.extend({ agent_count: z.number().int(), pull_rate: z.number().nullable(), accept_rate: z.number().nullable() })
SkillDetail = Skill.extend({ agents: z.array(z.object({ id: z.string(), name: z.string() })) })
SkillVersion = z.object({ version: z.number().int(), note: z.string().nullable(), created_at: z.string(), is_current: z.boolean() })
SkillVersionDetail = SkillVersion.extend({ body: z.string() })
CreateSkillInput = z.object({ name, description, type: SkillType, body, enabled: z.boolean().optional(), note: z.string().optional() })
UpdateSkillInput = CreateSkillInput.partial()
```
Ліміти (FR-2) задаються в серверному `schemas.ts` (Task 5), не в контрактах.

- [ ] **Step 1: Тест контрактів** — `SkillListItem.parse` приймає `pull_rate: null`; `SkillSource.parse('imported_file')` не кидає; `SkillVersion.parse({ …, note: null })` проходить.
- [ ] **Step 2:** `cd server && pnpm exec vitest run test/contracts.test.ts` → FAIL.
- [ ] **Step 3:** внести контракти в обидві копії; додати `note` у схему; `pnpm db:generate`; застосувати міграцію.
- [ ] **Step 4:** тест → PASS; `node scripts/check-shared-sync.mjs` → OK; `docker exec devdigest-postgres psql -U devdigest -c '\d skill_versions'` показує `note`.
- [ ] **Step 5: Commit** `feat(skills): version note column and skill contracts`

---

### Task 2: Домен скілів

**Files:**
- Create: `server/src/modules/skills/domain.ts`
- Test: `server/test/skills-domain.test.ts`

**Interfaces — Produces:**
```ts
type SkillType = 'rubric' | 'convention' | 'security' | 'custom';
interface SkillRecord { id; workspaceId; name; description; type: SkillType; source: SkillSource; body; enabled: boolean; version: number; createdAt: Date }
interface SkillVersionRecord { version: number; note: string | null; body: string; createdAt: Date }
interface SkillPatch { name?; description?; type?; body?; enabled? }
interface SkillChange { patch: SkillPatch; newVersionNote: string | null; bumpVersion: boolean }
const SKILL_LIMITS = { nameMax: 64, descriptionMax: 300, bodyMax: 20_000, noteMax: 120 } as const;
const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
const INITIAL_VERSION_NOTE = 'Initial version';
function restoreNote(version: number): string;            // "Restored from v3"
function planSkillUpdate(current: SkillRecord, input: SkillPatch & { note?: string }): SkillChange;
class SkillNameTakenError extends Error {}
```
`planSkillUpdate`: `bumpVersion = input.body !== undefined && input.body !== current.body`; поле `body` потрапляє в `patch` лише тоді; `newVersionNote = bumpVersion ? (input.note?.trim() || null) : null`.

- [ ] **Step 1: Тести** `planSkillUpdate`:
  - лише `description` → `bumpVersion: false`, `patch` без `body`, `newVersionNote: null`;
  - `body` такий самий → `bumpVersion: false`;
  - новий `body` + `note: ' Tightened scope '` → `bumpVersion: true`, `newVersionNote: 'Tightened scope'`;
  - новий `body` без `note` → `newVersionNote: null`;
  - `restoreNote(3) === 'Restored from v3'`.
- [ ] **Step 2:** `pnpm exec vitest run test/skills-domain.test.ts` → FAIL.
- [ ] **Step 3:** реалізувати.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(skills): domain rules for versions`

---

### Task 3: Порт і сервіс

**Files:**
- Create: `server/src/modules/skills/ports.ts`, `server/src/modules/skills/service.ts`
- Test: `server/test/skills-service.test.ts` (hermetic, in-memory реалізація порту в самому тесті)

**Interfaces:**
- Consumes: Task 2.
- Produces:
```ts
// ports.ts
interface SkillWithUsage extends SkillRecord { agentCount: number }
interface SkillsRepositoryPort {
  list(workspaceId: string): Promise<SkillWithUsage[]>;                   // createdAt asc
  get(workspaceId: string, id: string): Promise<SkillRecord | undefined>;
  agentsUsing(skillId: string): Promise<{ id: string; name: string }[]>;  // за назвою
  insert(workspaceId: string, input: NewSkill, note: string): Promise<SkillRecord>; // + рядок версії 1; кидає SkillNameTakenError
  update(workspaceId: string, id: string, decide: (current: SkillRecord) => SkillChange): Promise<SkillRecord | undefined>; // одна транзакція, рядок під .for('update'); кидає SkillNameTakenError
  delete(workspaceId: string, id: string): Promise<boolean>;
  listVersions(skillId: string): Promise<SkillVersionRecord[]>;           // version desc
  getVersion(skillId: string, version: number): Promise<SkillVersionRecord | undefined>;
}
interface SkillsDeps { skillsRepo: SkillsRepositoryPort }
type NewSkill = Pick<SkillRecord, 'name' | 'description' | 'type' | 'body' | 'enabled' | 'source'>;

// service.ts
class SkillsService {
  constructor(deps: SkillsDeps);
  list(ws): Promise<SkillWithUsage[]>;
  get(ws, id): Promise<{ skill: SkillRecord; agents: { id: string; name: string }[] }>;   // NotFoundError
  create(ws, input: Omit<NewSkill, 'source'> & { note?: string }): Promise<SkillRecord>;  // source 'manual'
  update(ws, id, input: SkillPatch & { note?: string }): Promise<SkillRecord>;            // NotFoundError
  delete(ws, id): Promise<void>;                                                          // NotFoundError
  listVersions(ws, id): Promise<{ current: number; versions: SkillVersionRecord[] }>;
  getVersion(ws, id, version): Promise<SkillVersionRecord>;                               // NotFoundError
  restore(ws, id, version): Promise<SkillRecord>;  // decide = planSkillRestore: інший body → нова версія з note restoreNote(v); той самий → без змін
}
```
`SkillNameTakenError` → `new AppError('conflict', 'A skill with this name already exists', 409, { field: 'name' })`.

- [ ] **Step 1: Тести сервісу:**
  - `create` → версія 1, у `listVersions` одна версія з note `'Initial version'`; з `note: 'Seed'` → `'Seed'`;
  - `update` з новим body → `version` 2, версії `[2, 1]`; лише `enabled` → версія лишається 1;
  - `create`/`update` з зайнятим ім'ям → `AppError` 409, `details.field === 'name'`;
  - `restore(…, 1)` при поточній 3 → версія 4, body = body версії 1, note `'Restored from v1'`; версії 1–3 не змінились;
  - `restore` неіснуючої версії, `get`/`update`/`delete` неіснуючого скіла → `NotFoundError`.
- [ ] **Step 2:** `pnpm exec vitest run test/skills-service.test.ts` → FAIL.
- [ ] **Step 3:** реалізувати порт і сервіс (сервіс не імпортує `container.ts`, `repository.ts`, `db/`, `fastify`).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(skills): service with versioning and restore`

---

### Task 4: Репозиторій і контейнер

**Files:**
- Create: `server/src/modules/skills/repository.ts` (`class SkillsRepository implements SkillsRepositoryPort`, приймає `DbOrTx`)
- Modify: `server/src/container.ts` — `get skillsRepo(): SkillsRepositoryPort` (лінивий, як `agentsRepo`)
- Test: `server/test/skills-repository.it.test.ts`

**Interfaces:** Consumes Task 3 (`SkillsRepositoryPort`). Produces `container.skillsRepo`.

Нотатки: `agentCount` — `left join` на `agent_skills` + `count()` з `group by`; помилку Postgres `23505` на `skills_workspace_name_uq` перетворювати на `SkillNameTakenError`; `update` в одній транзакції: `select … for update` → `decide(current)` → `update skills` (+ `version + 1`) → `insert skill_versions` якщо `bumpVersion`.

- [ ] **Step 1: Тести (реальний Postgres, `helpers/pg.ts`):**
  - `insert` створює рядок у `skill_versions` (version 1, note);
  - скіл, прив'язаний до двох агентів, → `agentCount: 2`; не прив'язаний → `0`;
  - дублікат імені → `SkillNameTakenError`; те саме ім'я в іншому workspace — дозволено;
  - **(Фокус 1)** два паралельні `update` з різним body → версії 2 і 3, у `skill_versions` три рядки, без винятку;
  - `delete` прибирає рядки `agent_skills` і `skill_versions` (каскад).
- [ ] **Step 2:** `pnpm exec vitest run test/skills-repository.it.test.ts` → FAIL (потрібен Docker).
- [ ] **Step 3:** реалізувати + getter у контейнері.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(skills): drizzle repository`

---

### Task 5: Схеми і маршрути

**Files:**
- Create: `server/src/modules/skills/schemas.ts`, `server/src/modules/skills/routes.ts` (`modules/index.ts` уже імпортує `./skills/routes.js` — **зараз сервер через це не стартує**, ця задача це виправляє)
- Test: `server/test/skills-routes.it.test.ts` (`app.inject`)

**Interfaces:**
- Consumes: Task 3 `SkillsService`, Task 1 контракти.
- Produces (REST, усе в межах workspace з `getContext`):

| Метод | Шлях | Тіло / відповідь |
|---|---|---|
| GET | `/skills` | `SkillListItem[]` (`pull_rate`/`accept_rate` = `null`) |
| GET | `/skills/:id` | `SkillDetail` |
| POST | `/skills` | `CreateSkillBody` → 201 `Skill` |
| PATCH | `/skills/:id` | `UpdateSkillBody` → `Skill` |
| DELETE | `/skills/:id` | `{ ok: true }` |
| GET | `/skills/:id/versions` | `SkillVersion[]` (desc, `is_current`) |
| GET | `/skills/:id/versions/:version` | `SkillVersionDetail` |
| POST | `/skills/:id/versions/:version/restore` | `Skill` |

`CreateSkillBody`: ліміти з `SKILL_LIMITS`/`SKILL_NAME_PATTERN`, `body` з `.refine(s => s.trim().length > 0)`. `toSkillDto(record)` → snake_case (`evidence_files: null`). Параметр версії — `z.coerce.number().int().positive()`.

- [ ] **Step 1: Тести:**
  - POST валідний → 201, `version: 1`, `source: 'manual'`; GET `/skills` містить його з `agent_count: 0`, `pull_rate: null`;
  - POST з `name: 'Bad Name'`, порожнім body (`'   '`), body з 20 001 символу, описом 301 символ → 422;
  - **(Фокус 3)** PATCH з чужим іменем → 409, `error.code === 'conflict'`, `error.details.field === 'name'`;
  - PATCH body з `note` → GET versions: `[{version:2, note, is_current:true}, {version:1, is_current:false}]`;
  - POST restore `/versions/1/restore` → `version: 3`; GET `/versions/3` body = body v1;
  - невідомий id → 404; id іншого workspace → 404; `/versions/abc` → 422.
- [ ] **Step 2:** `pnpm exec vitest run test/skills-routes.it.test.ts` → FAIL.
- [ ] **Step 3:** реалізувати; хендлер = `getContext` → один виклик сервісу → DTO.
- [ ] **Step 4:** тести → PASS; `pnpm typecheck`, `pnpm lint`, `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` → нуль нових порушень; `pnpm test` (весь сервер) зелений.
- [ ] **Step 5: Commit** `feat(skills): REST endpoints for skills and versions`

---

### Task 6: Клієнтські хуки і line diff

**Files:**
- Create: `client/src/lib/hooks/skills.ts`, `client/src/lib/line-diff.ts`, `client/src/lib/line-diff.test.ts`
- Modify: `client/src/lib/hooks/query-keys.ts` (+ `skill(id)`, `skillVersions(id)`, `skillVersion(id, v)`), `client/src/lib/hooks/index.ts`

**Interfaces — Produces:**
```ts
useSkills(): UseQueryResult<SkillListItem[]>
useSkill(id?: string | null): UseQueryResult<SkillDetail>
useCreateSkill(): mutation(CreateSkillInput) → Skill            // invalidate skills()
useUpdateSkill(): mutation({ id, patch: UpdateSkillInput }) → Skill // invalidate skills(), skill(id), skillVersions(id)
useDeleteSkill(): mutation(id)
useSkillVersions(id): UseQueryResult<SkillVersion[]>
useSkillVersion(id, version | null): UseQueryResult<SkillVersionDetail>
useRestoreSkillVersion(): mutation({ id, version }) → Skill
type DiffLine = { kind: 'same' | 'add' | 'del'; text: string };
lineDiff(before: string, after: string): DiffLine[]   // LCS по рядках, порядок як у unified diff
```

- [ ] **Step 1: Тести `lineDiff`:** однакові тексти → лише `same`; `'a\nb'` → `'a\nc'` дає `[same a, del b, add c]`; порожній `before` → усі `add`; `'\r\n'` трактується як `'\n'`.
- [ ] **Step 2:** `cd client && pnpm test -- line-diff` → FAIL.
- [ ] **Step 3:** реалізувати `lineDiff` і хуки за зразком `hooks/agents.ts`.
- [ ] **Step 4:** → PASS; `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(skills): client hooks and line diff`

---

### Task 7: Каркас сторінки, список, картка, Add Skill

**Files:**
- Create: `client/src/app/skills/_components/SkillsListView/SkillsListView.tsx` (+ `.test.tsx`), `…/SkillCard/SkillCard.tsx` (+ `.test.tsx`), `…/AddSkillButton/AddSkillButton.tsx`, `…/SkillDetail/SkillDetail.tsx` (шапка + вкладки)
- Modify: `client/src/app/skills/page.tsx`, `[id]/page.tsx`, `new/page.tsx`; видалити заглушки `SkillEditorView/index.ts`, `SkillPreviewPanel/index.ts` (константи `SkillEditorView/constants.ts` перенести в `SkillDetail/constants.ts`, `SKILL_NAME_PATTERN` узгодити з сервером); `messages/en/skills.json`

**Interfaces:**
- Consumes: Task 6 хуки, `filterSkills` (`SkillsListView/helpers.ts`), `SkillTypeBadge`.
- Produces: `<SkillsListView selectedId?: string; creating?: boolean />`; `type SkillTab = 'config' | 'preview' | 'evals' | 'stats' | 'versions'`; `<SkillDetail skill: SkillDetail; tab: SkillTab; onTabChange(tab) />`; `<SkillCard skill: SkillListItem; selected: boolean; onSelect(); onToggle(enabled) />`.

Поведінка: `/skills` → `router.replace` на перший скіл або порожній стан (`page.empty.*`, кнопка Create); вкладка — `?tab=`, невідома → `config`. Рядок картки: `{n} agents · — pull · — accept` (FR-7, null → «—»). Add Skill: основна кнопка → `/skills/new`; меню: Create skill (активний), Import from file…, Search community skills… (неактивні в M1, `title` «Coming in the next milestone»). Шапка: іконка, назва, бейдж type, бейдж `v{n}`, **Run on evals** `disabled` з підказкою (FR-8).

- [ ] **Step 1: Тести:**
  - список рендерить картки з `useSkills` (замоканий `fetch`), пошук `secret` залишає лише `secret-leakage-gate`;
  - картка: вимкнений скіл має `data-disabled`, рядок містить `3 agents`, `— pull`;
  - **(Фокус 5)** клік по перемикачу при PATCH 500 → перемикач знову `checked`, toast помилки;
  - `?tab=nope` → активна вкладка Config; клік Versions → URL `?tab=versions`;
  - Run on evals `disabled`.
- [ ] **Step 2:** `pnpm test -- skills` → FAIL.
- [ ] **Step 3:** реалізувати за [ui.md](ui.md) §1–2.
- [ ] **Step 4:** → PASS; `pnpm lint`, `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(skills): master-detail skills page`

---

### Task 8: Вкладка Config і створення

**Files:**
- Create: `client/src/app/skills/_components/SkillDetail/_components/ConfigTab/ConfigTab.tsx` (+ `.test.tsx`, `helpers.ts`)
- Modify: `messages/en/skills.json` (`config.*`)

**Interfaces:**
- Consumes: `useCreateSkill`, `useUpdateSkill`, `estimateTokens`.
- Produces: `<ConfigTab skill?: SkillDetail /* undefined = створення */ />`; `isDirty(initial: FormValues, current: FormValues): boolean`; `type FormValues = { name; description; type; body; enabled }`.

Поведінка (FR-9, FR-10): підказка під Description — «Description is the skill's interface — write it as a directive: Use when …: flag …»; редактор body з номерами рядків, шапка `{name}.md`, бейдж `unsaved`, `{n} tokens`; поле Change note з'являється лише при зміненому body; Save неактивна без змін; Discard повертає значення; `beforeunload` і перехід на інший скіл при `isDirty` → `confirm`. Форма ініціалізується з `key={skill.id + skill.version}`. Перемикач Enabled у шапці форми зберігає одразу (як на картці), а не через Save. 409 → помилка під Name. Створення → після успіху `router.push('/skills/{id}')`. Кнопка **Delete** (у панелі дій, лише для наявного скіла) → `confirm` з текстом `config.deleteConfirm` («Delete {name}? It will be unlinked from {count} agents.», `count = skill.agents.length`) → `useDeleteSkill` → `router.replace('/skills')`.

- [ ] **Step 1: Тести:**
  - редагування body показує `unsaved` і поле Change note; редагування лише опису — `unsaved` є, Change note нема;
  - Save надсилає PATCH лише зі зміненими полями + `note`;
  - 409 → текст помилки біля Name;
  - лічильник токенів = `estimateTokens(body)`;
  - **(Фокус 4)** з незбереженими змінами клік по іншій картці → `window.confirm` викликано; після підтвердження поле Name показує ім'я нового скіла;
  - режим створення: без вкладок Stats/Versions/Evals, після успіху — перехід на `/skills/{id}`;
  - Delete на скілі з 2 агентами → `confirm` з «2 agents»; після підтвердження — `DELETE /skills/{id}` і перехід на `/skills`.
- [ ] **Step 2:** `pnpm test -- ConfigTab` → FAIL.
- [ ] **Step 3:** реалізувати.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(skills): config editor with versioned save`

---

### Task 9: Preview, Versions, Evals, Stats

**Files:**
- Create у `SkillDetail/_components/`: `PreviewTab/PreviewTab.tsx`, `VersionsTab/VersionsTab.tsx`, `VersionDiffModal/VersionDiffModal.tsx`, `EvalsTab/EvalsTab.tsx`, `StatsTab/StatsTab.tsx` (+ `.test.tsx` для Preview, Versions, Stats)
- Modify: `messages/en/skills.json` (`preview.*`, `versions.*`, `evals.*`, `stats.*`)

**Interfaces:** Consumes `useSkillVersions`, `useSkillVersion`, `useRestoreSkillVersion`, `lineDiff`, `SkillDetail.agents`.

Поведінка: Preview (FR-11) — `react-markdown` + `remark-gfm`, без `rehype-raw`, посилання `target="_blank" rel="noopener noreferrer"`. Versions (FR-12) — бейдж `{n} versions`, дата `YYYY-MM-DD` (`lib/format-date`), Current / Diff / Restore; Restore — `confirm`, потім мутація, вкладка лишається Versions. Diff — модалка: рядки `add` зеленим, `del` червоним (версія → поточна). Evals (FR-15) — порожній стан. Stats (M1-частина FR-13) — плитка Used by і список «Agents using this skill» з `Open` → `/agents/{id}`; Pull frequency, Accept rate, Findings (30d) — «—»; картка категорій — «No attributed findings yet».

- [ ] **Step 1: Тести:**
  - Preview рендерить `# PR Quality Rubric` як `h1`; `<script>` у body не потрапляє в DOM;
  - Versions: поточна має бейдж Current і не має Diff/Restore; Restore після `confirm` викликає `POST …/versions/2/restore`;
  - Diff-модалка показує доданий рядок із `data-kind="add"`;
  - Stats: `3 agents`, кнопка Open веде на `/agents/{id}`, Accept rate показує «—».
- [ ] **Step 2:** `pnpm test -- skills` → FAIL.
- [ ] **Step 3:** реалізувати за [ui.md](ui.md) §4–7.
- [ ] **Step 4:** → PASS; `pnpm lint`, `pnpm typecheck`, `pnpm test` (весь клієнт) зелені.
- [ ] **Step 5: Commit** `feat(skills): preview, versions with diff/restore, stats and evals tabs`

---

### Task 10: Ручна перевірка і нотатки

- [ ] **Step 1:** `./scripts/dev.sh`; у браузері: створити скіл → змінити body з приміткою → Versions показує v2 → Diff → Restore v1 → v3; перейменувати на зайняте ім'я → помилка під полем; вимкнути скіл на картці; видалити скіл (confirm з кількістю агентів).
- [ ] **Step 2:** звірити екрани зі скріншотами (Config, Preview, Stats, Versions); розбіжності — у `specs/skills/ui.md` як відомі відхилення.
- [ ] **Step 3:** суттєві нові знахідки — у `server/INSIGHTS.md` / `client/INSIGHTS.md` за `engineering-insights` (`.claude/skills/engineering-insights/SKILL.md` читати напряму).
- [ ] **Step 4: Commit** `docs(skills): M1 notes`

## Не входить у M1
Імпорт файлу і спільнота — M3 (пункти меню є, але неактивні). Вкладка Skills в агенті — M2. Атрибуція знахідок і реальні Stats — M5.
