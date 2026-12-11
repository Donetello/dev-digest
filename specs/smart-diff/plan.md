# Smart Diff — план розробки

**Goal:** вкладка **Files changed** за замовчуванням показує файли PR згрупованими за роллю (`core` → `tests` → `wiring` → `docs` → `boilerplate`; `docs` і `boilerplate` згорнуті), з лічильником файлів зі знахідками на заголовку групи, крапкою на файлі, карткою знахідки (Accept / Dismiss) під рядком `start_line` і блоком «поза diff» у кінці файла; перемикач **Original order** повертає порядок GitHub; групування — детерміноване, без моделі, через новий `GET /pulls/:id/smart-diff`.
**Spec:** `specs/smart-diff/spec.md` (затверджено; розділ «Рішення власника» остаточний)
**Architecture:** Сервер: чистий класифікатор `classifyFile(path)` і побудова груп — у `server/src/modules/reviews/domain.ts`, патерни й порядок ролей — у `server/src/modules/reviews/constants.ts`; новий use case `SmartDiffService` у власному файлі легасі-модуля `reviews` з вузькими `SmartDiffDeps`, порт `SmartDiffRepo` реалізує `repository/smart-diff.repo.ts`, контейнер з'єднує, `reviews/routes.ts` віддає `GET /pulls/:id/smart-diff` (відповідь валідується `SmartDiffResponse`). Клієнт: хук `usePrSmartDiff` у `lib/hooks/smart-diff.ts`; спільний `components/diff-viewer` отримує слот для карток знахідок (render-prop `DiffFindingApi.renderCard`), тож картку маршруту (`FindingCard`) підставляє `DiffTab`, а не сам viewer; групи рендерить новий приватний компонент `DiffTab/_components/SmartDiffGroups`.
**Assumptions:** (рішення, яких spec не фіксує дослівно)
- A1. **Маршрут і класифікатор — у модулі `reviews`**, не в `pulls` і не в новому модулі. Причини: (1) на L08 класифікатор фільтруватиме файли перед збиранням промпта в `reviews/run-executor.ts`, а модуль не може імпортувати сусідній модуль (ESLint); (2) знахідки й рев'ю — дані `reviews`; (3) там уже є сусідній зразок `GET /pulls/:id/intent` з тією ж формою (власний файл use case + вузькі `Deps`). `pr_files` читає власний репозиторій use case — так само, як `repository/intent.repo.ts`.
- A2. **Семантика патернів** (glob, з урахуванням регістру): патерн **без `/`** порівнюється з іменем файла (basename) на будь-якій глибині (`*.lock`, `index.ts`, `*.config.*`, `README*`, `LICENSE`); патерн **з `/`** порівнюється з усім шляхом від кореня репозиторію (`dist/**`, `e2e/**`, `docs/**`, `.github/**`, `.claude/**`); `**/` — нуль або більше тек; `/**` у кінці — будь-що всередині; `*` — будь-які символи, крім `/`. `**/*.test.ts(x)` зі spec розгортається у два патерни (`**/*.test.ts`, `**/*.test.tsx`). Наслідок, зафіксований тестом: `client/dist/app.js` і `src/build/compiler.ts` → `core` (spec пише `dist/**`/`build/**` без `**/`, на відміну від `**/test/**`). Див. Open questions.
- A3. Порядок файлів **усередині групи** — за шляхом (зростання), сервер. «Original order» = масив `pr.files` з `GET /pulls/:id` як є (його оновлює GitHub при кожному відкритті PR).
- A4. Перемикач показу коментарів у `DiffTab` ховає і GitHub-треди, і картки знахідок (разом із блоком «поза diff»); смужка, підпис і крапки лишаються. **Значення за замовчуванням змінюється на «показано»** (зараз — приховано), інакше критерій P1 «під рядком видно коментар зі знахідкою» потребує зайвого кліку. Кнопка видима, коли `коментарі GitHub + картки знахідок > 0`, і в підписі (`diff.hideComments`/`diff.showComments`) — сума обох.
- A5. «Рев'ю запускали» = у `GET /pulls/:id/reviews` є хоча б одне рев'ю. До того: замість лічильників один рядок `smartDiff.reviewNotRun`, на заголовках груп `● N` немає. Після: **кожна** група показує `● N` (червона крапка при N > 0, приглушена — при 0).
- A6. Після **Dismiss** знахідка зникає з diff разом із карткою (рішення власника: dismissed не позначаються); після **Accept** картка лишається з бейджем «Accepted».
- A7. Перемикач Smart / Original — локальний стан `DiffTab` (за замовчуванням Smart), не параметр URL; скидається при зміні вкладки.
- A8. Поки `smart-diff` вантажиться — скелетон у режимі Smart. Якщо запит упав або відповідь не покриває всі шляхи `pr.files` (застарілі `pr_files`), показується Original order і рядок `smartDiff.unavailable`.
- A9. Картка в diff — наявний `FindingCard` (`defaultExpanded`); клік по її заголовку згортає тіло — це покриває P3 «згортається в один рядок».

## Modules affected
| Module | What changes | Checks to run |
|---|---|---|
| `server/src/vendor/shared` + `client/src/vendor/shared` | `SmartDiffRole` → 5 значень у порядку показу (ідентично в обох `contracts/brief.ts`) | `node scripts/check-shared-sync.mjs` |
| `server/` | `modules/reviews/{constants,domain,ports,schemas,routes}.ts`, новий `modules/reviews/smart-diff-service.ts`, новий `modules/reviews/repository/smart-diff.repo.ts`, `container.ts`; тести | `pnpm typecheck`, `pnpm lint`, hermetic vitest, `test/smart-diff.it.test.ts` (Docker), `check-layers.mjs` |
| `client/` | `lib/hooks/{query-keys,smart-diff,reviews,index}.ts`; `components/diff-viewer/**` (слот карток, блок «поза diff»); `DiffTab` + новий `DiffTab/_components/SmartDiffGroups`; `PrDetailView`, `PrDetailHeader` (sticky-зсув); `messages/en/{prReview,shell}.json` | `pnpm typecheck`, `pnpm lint`, `pnpm test` |

Міграцій немає (нових таблиць/колонок немає). `reviewer-core/` і `e2e/` не змінюються.

## Skills the implementer will apply
| Skill | Files it governs in this plan | Rules that shaped this plan |
|---|---|---|
| `onion-architecture` | `server/src/modules/reviews/{constants,domain,ports,smart-diff-service,schemas,routes}.ts`, `server/src/modules/reviews/repository/smart-diff.repo.ts`, `server/src/container.ts` | «A new use case in a legacy module goes in its own file with its own narrow `Deps`» → `smart-diff-service.ts` + `SmartDiffDeps { smartDiff: SmartDiffRepo }` у `reviews/ports.ts`, сервіс не бачить `Container` (маршрут передає `container`). «Write inward-out» → порядок задач 2→3→4 (domain → ports → service → repository → container → schemas → routes). «Domain: zod only, pure» → класифікатор і `buildSmartDiff` без I/O і без npm-пакетів (glob-матчер — власний, не `minimatch`/`picomatch`). «Only repository touches drizzle» → запити в `repository/smart-diff.repo.ts` (шлях `repository/**` — інфраструктура в `depcruise.onion.cjs`); «repository only reads and writes» → вибір «найновіше рев'ю кожного агента» й відсіювання dismissed — у `domain.ts`, не в SQL. «Only `container.ts` does `new <Repository>`» → геттер `smartDiff`. «Service returns domain types; routes map with `to<Name>Dto`» → `SmartDiffView` (camelCase) → `toSmartDiffDto` у `schemas.ts` → `SmartDiffResponse`. «Test by ring» → domain/service — hermetic з in-memory портом з доменних типів; repository+route — `*.it.test.ts`. «Cross-module needs» → модуль `reviews`, бо L08-споживач теж у ньому (A1). |
| `fastify-best-practices` | `server/src/modules/reviews/routes.ts` | Схема-first: `params: IdParams` (uuid → 422 до хендлера), `response: { 200: SmartDiffResponse }` (серіалізатор zod уже ввімкнено в `app.ts`); хендлер: `getContext` → один виклик сервісу → DTO, без розгалужень. GET дешевий — без окремого `rateLimit`, діє глобальний. |
| `drizzle-orm-patterns` | `server/src/modules/reviews/repository/smart-diff.repo.ts` | Лише потрібні колонки в `select({...})`; `orderBy(asc(path))` для файлів, `desc(createdAt)` для рев'ю (та сама сортировка, що в `reviewsForPull`); знахідки одним запитом `inArray(reviewId, ids)`, порожній список id — ранній `return []`. |
| `zod` | обидва `contracts/brief.ts`, `server/src/modules/reviews/schemas.ts` | `schema-use-enums` → ролі лише через `z.enum`; порядок `options` = порядок показу (перевіряється тестом). `parse-validate-early` → відповідь маршруту валідується схемою відповіді, ручного `parse` у хендлері немає. |
| `typescript-expert` | нові типи й інтерфейси (`SmartDiffView`, `SmartDiffRepo`, `DiffFindingApi`, `SmartDiffFileGroup`) | Без `any`/`as unknown`; `SMART_DIFF_ROLE_ORDER` типізувати `readonly SmartDiffRole[]` через `satisfies`; CSS-змінна в `style` (Task 9) — тип `React.CSSProperties & Record<\`--${string}\`, string>`, а не `as`. |
| `security` | усі нові/змінені не-тестові `*.ts`/`*.tsx` | A01: новий GET перевіряє, що PR належить workspace (інакше 404), до будь-якого читання файлів/знахідок. Шляхи файлів PR контролює автор PR → матчинг лише за константними патернами, якорі `^…$`, без вкладених квантифікаторів (ReDoS), `RegExp` ніколи не будується з даних. Текст знахідки (вивід моделі) рендериться лише наявним `FindingCard` → `Markdown` з `@devdigest/ui`; без `dangerouslySetInnerHTML`. Маршрут не викликає LLM і нічого не пише. |
| `frontend-ui-architecture` | `client/src/lib/hooks/**`, `client/src/components/diff-viewer/**`, `client/src/app/repos/[repoId]/pulls/[number]/_components/{DiffTab,PrDetailView,PrDetailHeader}/**` | `components/` не імпортує `app/` (ESLint-зона) → спільний viewer не знає `FindingCard`: картку підставляє маршрут через слот `DiffFindingApi.renderCard`, як уже зроблено з `DiffCommentApi`. «Pass JSX as children or a slot first» → `CodeLine` отримує картки як `children`; `SmartDiffGroups` отримує `renderFiles(files)` і не тягне `commenting`/`findings` крізь себе. Драбина: `SmartDiffGroups` має одного споживача (`DiffTab`) → вкладена тека `DiffTab/_components/SmartDiffGroups/` (прецедент — `IntentCard/_components/IntentDetails`); `useElementHeight` — один споживач → у теці `PrDetailView`. Дані — лише через `lib/hooks/*`, ключ — лише з `query-keys.ts`. Форма тек як у сусідів: `Name.tsx`, `index.ts`, `styles.ts`, `constants.ts`, `helpers.ts`, `Name.test.tsx`. Стилі — `styles.ts` з `CSSProperties`, як у всьому клієнті (проєктна конвенція перекриває «Tailwind utility classes» з `react-best-practices`). |
| `react-best-practices` | ті самі `*.tsx` | Похідне — під час рендера (групи, лічильники, `reviewed`), без `useState`+`useEffect`; `useEffect` лише для `ResizeObserver` (зовнішня система) з прибиранням. `key` — `path`/`finding.id`, не індекс (зокрема в `DiffViewer`). `{count > 0 && …}`, не `{count && …}`. React 19: `ref` як звичайний проп у `PrDetailHeader`, без `forwardRef`. Перемикачі — справжні `<button>` з `aria-pressed`/`aria-expanded`. |
| `next-best-practices` | ті самі `*.tsx` | `"use client"` лише у файлах з хуками/подіями (як сусіди); серверних сторінок не чіпаємо. |
| `react-testing-library` | `client/src/lib/hooks/smart-diff.test.tsx`, `query-keys.test.ts`, `components/diff-viewer/{findings,helpers}.test.ts`, `FileCard.test.tsx`, `SmartDiffGroups.test.tsx`, `DiffTab.test.tsx` | Мок лише на межі мережі (`vi.stubGlobal("fetch")`, як `lib/hooks/intent.test.tsx`), справжній `QueryClient`; запити за роллю/текстом; кілька довших сценаріїв замість багатьох дрібних; `NextIntlClientProvider` з потрібними просторами назв. |

`engineering-insights`, `mermaid-diagram`, `pr-self-review` — `review: false`, не враховані. `client/messages/en/*.json` не підпадає під жоден скіл (лише i18n-правило з `client/CLAUDE.md`). Тести (`**/*.test.ts(x)`) за `routing.json` не під `onion-architecture`/`security`.

## INSIGHTS applied
- `INSIGHTS.md` (корінь) — «`vendor/shared` — це дві фізичні копії» → одна задача (Task 1) з ідентичною правкою обох `brief.ts` і `check-shared-sync`. `brief.ts` у `scripts/shared-sync-baseline.json` **немає** → копії мусять лишитися байт-у-байт однаковими, `--update-baseline` не потрібен.
- `INSIGHTS.md` (корінь) — «Вихідні файли у checkout мають CRLF» (Update 2026-12-08/10) → правити лише Edit/Write, жодних саморобних скриптів; Global Constraints.
- `INSIGHTS.md` (корінь) — «Seeded demo-PR `acme/payments-api#482` має порожній diff» → живу перевірку карток робити на реальному PR із клоном (Task 10); e2e `05-pr-diff` на сиді лишається зеленим (усі чотири сид-файли — `core`, група розгорнута).
- `server/INSIGHTS.md` — «Модулю потрібне чуже…» → обґрунтування A1: власний репозиторій use case читає `pr_files`, сусідніх модулів не імпортуємо.
- `server/INSIGHTS.md` — «8 серверних unit-тестів падають на Windows» і «Повний `vitest run` може показати інтеграційні файли як skipped» (Update 2026-12-10: надійно — `--no-file-parallelism`) → Global Constraints і Verification.
- `server/INSIGHTS.md` — «Перевірка вживу без dev-бази: окремий Postgres + окремі порти» і запис про старий `tsx watch`, що не підхопив новий маршрут → рецепт живої перевірки в Task 10 (перевірити, чий процес слухає порт).
- `client/INSIGHTS.md` — «Ключі запитів — лише з `lib/hooks/query-keys.ts`» → `queryKeys.prSmartDiff` + рядок у `query-keys.test.ts`.
- `client/INSIGHTS.md` — «Компонент із `useTranslations` ламає тести без `NextIntlClientProvider`» (+ Update: спільний компонент читає свій простір назв) і «JSON там у LF» → нові ключі в наявних `prReview.json`/`shell.json`; тести `DiffTab`/`FileCard` дають провайдеру і `prReview`, і `shell`.
- `client/INSIGHTS.md` — «Лічильники severity… dismissed-знахідки лишаються в списку» → свідома відмінність: у diff dismissed **не** рахуються й не показуються (рішення власника), тож не копіювати логіку `FindingsPanel`.
- `client/INSIGHTS.md` — Open question «`RunStatus` повторно викликає `onDone`… гонка» → Risks: інвалідація smart-diff іде тим самим `refreshAfterRun`, тож має ту саму відому гонку; не лагодимо тут.
- `client/INSIGHTS.md` — «Один відсутній імпорт кладе весь `next dev`» → `pnpm typecheck` перед браузерною перевіркою (Task 10).

## Global Constraints
- **Do-not-touch:** `server/src/db/migrations/**` (міграцій у плані немає взагалі), `server/src/vendor/**` крім `shared/contracts/brief.ts`, `client/src/vendor/ui/**` (зокрема `Toggle`, `SectionLabel`, `Button` — лише використовувати). Жодна інша частина `vendor/shared` не змінюється.
- **`vendor/shared`:** лише Task 1, обидві копії `contracts/brief.ts` ідентично; після — `node scripts/check-shared-sync.mjs` → «in sync (12 files, 5 known-diverged in baseline)».
- **Шари сервера:** `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (з кореня репо) — «0 new violations (40 known)»; `depcruise.onion.cjs` і `known-violations.json` не редагуються. `pnpm lint` у `server/` — модуль не імпортує сусідній модуль і `adapters/`. `reviews/constants.ts` вважається доменним кільцем: містить лише дані й `import type { SmartDiffRole } from '@devdigest/shared'`, нічого з модуля не імпортує.
- **Межі клієнта:** `components/diff-viewer/**` не імпортує нічого з `src/app/**` (ESLint `import-x/no-restricted-paths`); новий верхній маршрут не додається (ROUTES не змінюється).
- **Без моделі:** новий маршрут і клієнтський код не викликають LLM (критерій P2; перевіряється в it-тесті).
- **i18n:** увесь видимий текст і `aria-label`/`title` — через next-intl (`prReview.json` → `smartDiff.*`/`diff.*`, `shell.json` → `diffViewer.*`); JSON лишається в LF.
- **CRLF:** правити лише Edit/Write; нові файли з Write — як є (LF git не ламає).
- **Відомі падіння, не регресії:** у `server/` 8 тестів (`test/indexer-pipeline.test.ts` ×6, `test/git-adapter-safety.test.ts` ×2) падають на Windows; остання hermetic-базова лінія — «8 failed | 436 passed» (444, 43 файли) → після плану очікується ті самі 8 failed, +2 файли. Повний прогін може показати `*.it.test.ts` як skipped при живому Docker — інтеграційні запускати окремо з `--no-file-parallelism`. Для `client/` відомих падінь не записано: `pnpm test` має бути зеленим.
- Жодних комітів, push чи pull request — це робить власник (і опис PR із субагентами та висновком `plan-verifier` — теж власник).

## Tasks

### Task 1: Контракт — `SmartDiffRole` з п'ятьма ролями (обидві копії)
**Module:** `server/` + `client/` · **Skills:** `zod`, `typescript-expert`
**Files:**
- Modify: `server/src/vendor/shared/contracts/brief.ts` (рядок `SmartDiffRole`)
- Modify: `client/src/vendor/shared/contracts/brief.ts` (той самий рядок, ідентично)
- Test: `server/test/contracts.test.ts`
**Consumes:** —
**Produces:**
```ts
export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']); // порядок = порядок показу
```
(`SmartDiffFile`, `SmartDiffGroup`, `SmartDiff`, `SmartDiffResponse` не змінюються.)

- [ ] Тест (падає): у `contracts.test.ts` поруч із `'SmartDiff (data.jsx DIFF)'` — `SmartDiffRole.options` дорівнює `['core','tests','wiring','docs','boilerplate']`; `SmartDiff.parse` приймає групи з ролями `tests` і `docs`; `SmartDiffRole.parse('vendor')` кидає.
- [ ] `cd server && pnpm exec vitest run test/contracts.test.ts` → FAIL.
- [ ] Змінити рядок в обох копіях; `git diff server/src/vendor/shared client/src/vendor/shared` — правки однакові рядок у рядок.
- [ ] `node scripts/check-shared-sync.mjs` (корінь) → «vendor/shared in sync (12 files, 5 known-diverged in baseline)», exit 0.
- [ ] `pnpm exec vitest run test/contracts.test.ts` у `server/` → PASS; `pnpm typecheck` у `server/` і в `client/` → 0 помилок.

### Task 2: Класифікатор `classifyFile` — таблиця тестів спершу
**Module:** `server/` · **Skills:** `onion-architecture`, `security`, `typescript-expert`
**Files:**
- Modify: `server/src/modules/reviews/constants.ts` (додати секцію Smart Diff; `REVIEW_STRATEGY` не чіпати)
- Modify: `server/src/modules/reviews/domain.ts` (нова секція «Smart Diff»; оновити шапковий коментар файла — тепер не лише intent)
- Test (Create): `server/test/smart-diff-classify.test.ts`
**Consumes:** Task 1 (`SmartDiffRole` з 5 значеннями)
**Produces:**
```ts
// constants.ts — єдине місце з патернами й порядком ролей
export const SMART_DIFF_ROLE_ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const satisfies readonly SmartDiffRole[];
/** Порядок ПЕРЕВІРКИ (≠ порядок показу): перше правило, що збіглося, виграє; нічого не збіглося → SMART_DIFF_FALLBACK_ROLE. */
export const SMART_DIFF_RULES: readonly { role: SmartDiffRole; patterns: readonly string[] }[] = [
  { role: 'boilerplate', patterns: ['*.lock', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'dist/**', 'build/**',
      '**/__snapshots__/**', '*.snap', '*.generated.*', '*.min.js'] },
  { role: 'tests', patterns: ['**/*.test.ts', '**/*.test.tsx', '**/*.it.test.ts', '**/*.spec.ts', '**/test/**', '**/tests/**',
      '**/__tests__/**', 'e2e/**'] },
  { role: 'wiring', patterns: ['index.ts', 'index.js', '*.config.*', 'tsconfig*.json', '.eslintrc*', '.env*',
      'docker-compose*.yml', '.github/**', '.claude/**'] },
  { role: 'docs', patterns: ['**/*.md', 'docs/**', 'README*', 'CHANGELOG*', 'LICENSE'] },
];
export const SMART_DIFF_FALLBACK_ROLE: SmartDiffRole = 'core';
// domain.ts
export function classifyFile(path: string): SmartDiffRole;
```
Семантика патернів — A2. Реалізація: власний маленький glob-матчер у `domain.ts` (не npm-пакет — `domain-no-frameworks`); скомпілювати патерни один раз на рівні модуля; якщо через `RegExp` — лише з констант, з якорями `^…$`, `*` → `[^/]*`, без вкладених квантифікаторів. Функція чиста, без I/O, імпортується тестом напряму (`../src/modules/reviews/domain.js`) — так її на L08 візьме `run-executor`.

- [ ] Тест (падає), table-driven `it.each([path, role])`, мінімум: **спірні** `src/__tests__/__snapshots__/x.snap` → `boilerplate`, `.claude/skills/security/SKILL.md` → `wiring`, `e2e/README.md` → `tests`; `pnpm-lock.yaml`, `client/pnpm-lock.yaml`, `yarn.lock`, `Cargo.lock`, `package-lock.json`, `dist/index.js` (boilerplate вище за barrel), `build/out.js`, `src/api.generated.ts`, `public/app.min.js` → `boilerplate`; `server/test/reviews.it.test.ts`, `client/src/a/B.test.tsx`, `src/x.spec.ts`, `src/tests/helpers.ts`, `src/__tests__/a.ts`, `e2e/specs/flow.json`, `server/test/index.ts` (tests вище за wiring) → `tests`; `server/src/modules/index.ts`, `vitest.config.ts`, `client/eslint.config.mjs`, `client/tsconfig.json`, `tsconfig.test.json`, `.eslintrc.json`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml` → `wiring`; `README.md`, `server/CLAUDE.md`, `docs/arch.png`, `CHANGELOG`, `LICENSE` → `docs`; `src/app.ts`, `src/indexer.ts` (не `index.ts`), `src/contest.ts` (не test), `client/dist/app.js` і `src/build/compiler.ts` (A2: якір від кореня), `server/src/vendor/shared/contracts/brief.ts` → `core`. Окремо: `SMART_DIFF_ROLE_ORDER` дорівнює `SmartDiffRole.options` (порядок показу не розійдеться з контрактом); кожна роль, крім fallback, має правило в `SMART_DIFF_RULES`.
- [ ] `cd server && pnpm exec vitest run test/smart-diff-classify.test.ts` → FAIL.
- [ ] Реалізувати константи й `classifyFile`.
- [ ] Той самий тест → PASS; `pnpm typecheck` → 0; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (корінь) → «0 new violations».

### Task 3: Побудова Smart Diff — domain, порт, use case (hermetic)
**Module:** `server/` · **Skills:** `onion-architecture`, `typescript-expert`, `security`
**Files:**
- Modify: `server/src/modules/reviews/domain.ts` (типи + `latestFindingRefs`, `buildSmartDiff`)
- Modify: `server/src/modules/reviews/ports.ts` (`SmartDiffRepo`, `SmartDiffDeps`)
- Create: `server/src/modules/reviews/smart-diff-service.ts`
- Test (Create): `server/test/smart-diff-service.test.ts`
**Consumes:** Task 2
**Produces:**
```ts
// domain.ts
export interface SmartDiffSourceFile { path: string; additions: number; deletions: number }
/** One review of the PR with the line anchors of its findings. */
export interface ReviewFindingRefs { reviewId: string; agentId: string | null;
  findings: { file: string; startLine: number; dismissed: boolean }[] }
export interface FindingRef { file: string; startLine: number }
export interface SmartDiffFileView { path: string; additions: number; deletions: number; findingLines: number[] }
export interface SmartDiffView {
  groups: { role: SmartDiffRole; files: SmartDiffFileView[] }[];
  split: { tooBig: false; totalLines: number };
}
/** Reviews newest-first → non-dismissed findings of each agent's newest review (key: agentId ?? reviewId). */
export function latestFindingRefs(reviews: ReviewFindingRefs[]): FindingRef[];
export function buildSmartDiff(files: SmartDiffSourceFile[], findings: FindingRef[]): SmartDiffView;
// ports.ts
export interface SmartDiffRepo {
  /** True when the PR exists in this workspace. */
  hasPull(workspaceId: string, prId: string): Promise<boolean>;
  /** The PR's changed files, ordered by path. */
  listFiles(prId: string): Promise<SmartDiffSourceFile[]>;
  /** Every review of the PR, newest first, with its findings' anchors. */
  listReviewFindings(prId: string): Promise<ReviewFindingRefs[]>;
}
export interface SmartDiffDeps { smartDiff: SmartDiffRepo }
// smart-diff-service.ts
export class SmartDiffService {
  constructor(private readonly deps: SmartDiffDeps) {}
  /** Deterministic grouping; never calls a model. NotFoundError when the PR is not in the workspace. */
  get(workspaceId: string, prId: string): Promise<SmartDiffView>;
}
```
Правила: `latestFindingRefs` — дзеркало клієнтського `latestFindingsPerAgent` (`client/src/app/repos/[repoId]/pulls/[number]/helpers.ts`) + відсіювання `dismissed`; `buildSmartDiff` — групи в порядку `SMART_DIFF_ROLE_ORDER`, **порожні групи пропускаються** (рішення власника), файли в групі — у вхідному порядку; `findingLines` — унікальні `startLine` знахідок цього шляху, за зростанням; знахідки на шляхах, яких немає серед файлів, ігноруються; `totalLines = Σ(additions + deletions)`; `tooBig` завжди `false` (spec). Сервіс: `hasPull` → інакше `throw new NotFoundError('Pull request not found')` (`platform/errors.js`); далі `listFiles` і `listReviewFindings` паралельно; повертає доменний тип. Сервіс не імпортує `container.ts`, `repository/**`, `db/**`, `fastify`, `schemas.ts`.

- [ ] Тест (падає), in-memory `SmartDiffRepo` з доменних типів (як `MemoryIntentRepo` у `test/reviews-intent-service.test.ts`): (1) PR з файлами всіх п'яти ролей без рев'ю → п'ять груп у порядку `core,tests,wiring,docs,boilerplate`, усі `findingLines: []`, `totalLines` = сума; (2) лише `core` і `boilerplate` → дві групи (порожні пропущено); (3) агент A: старе рев'ю з `src/app.ts:5`, нове — з `src/app.ts:9` і dismissed `src/app.ts:12`; агент B — `src/app.ts:9` (дубль) і `src/gone.ts:1` (файла немає в PR) → `src/app.ts` має `findingLines [9]`; (4) рев'ю з `agentId: null` рахуються кожне окремо (ключ — `reviewId`); (5) інший workspace → `NotFoundError`, і ні `listFiles`, ні `listReviewFindings` не викликано.
- [ ] `cd server && pnpm exec vitest run test/smart-diff-service.test.ts` → FAIL.
- [ ] Реалізувати domain, ports, сервіс.
- [ ] Тест → PASS; `pnpm typecheck` → 0; `check-layers.mjs` → «0 new violations».

### Task 4: Репозиторій, контейнер, DTO і маршрут `GET /pulls/:id/smart-diff`
**Module:** `server/` · **Skills:** `onion-architecture`, `drizzle-orm-patterns`, `fastify-best-practices`, `zod`, `security`
**Files:**
- Create: `server/src/modules/reviews/repository/smart-diff.repo.ts`
- Modify: `server/src/container.ts` (override `smartDiff?: SmartDiffRepo`, поле `_smartDiff`, геттер `smartDiff` за зразком `intents`)
- Modify: `server/src/modules/reviews/schemas.ts` (`toSmartDiffDto`)
- Modify: `server/src/modules/reviews/routes.ts` (маршрут + рядок у шапковому коментарі)
- Test (Create): `server/test/smart-diff.it.test.ts` (Docker)
**Consumes:** Task 3
**Produces:**
```ts
// repository/smart-diff.repo.ts
export class SmartDiffRepository implements SmartDiffRepo { constructor(private db: DbOrTx) {} … }
// container.ts
get smartDiff(): SmartDiffRepo   // overrides.smartDiff ?? (this._smartDiff ??= new SmartDiffRepository(this.db))
// schemas.ts
export function toSmartDiffDto(view: SmartDiffView): SmartDiffResponse;
//   → { groups: [{ role, files: [{ path, additions, deletions, finding_lines }] }],
//       split_suggestion: { too_big: false, total_lines, proposed_splits: [] } }   // pseudocode_summary не віддаємо
// routes.ts
app.get('/pulls/:id/smart-diff', { schema: { params: IdParams, response: { 200: SmartDiffResponse } } }, handler)
```
Репозиторій: зразок — `repository/intent.repo.ts` (`IntentRepository.getPull`/`listFiles`) і `reviewsForPull` у `repository/review.repo.ts`; `hasPull` — `select({ id })` з `pullRequests` за `workspaceId` + `id`; `listFiles` — `path, additions, deletions` з `prFiles`, `orderBy(asc(path))`; `listReviewFindings` — `reviews` за `prId`, `orderBy(desc(createdAt))`, потім `findings` (`reviewId, file, startLine, dismissedAt`) через `inArray`; мапінг рядків у доменні типи всередині файла (`dismissed = dismissedAt != null`). Маршрут у `reviews/routes.ts`: `const smartDiffs = new SmartDiffService(container);` поруч з `intents`; хендлер — `getContext` → `smartDiffs.get(workspaceId, req.params.id)` → `toSmartDiffDto`. Імпорт `SmartDiffResponse` — значенням з `@devdigest/shared`.

- [ ] Тест (падає) `smart-diff.it.test.ts` за зразком `test/reviews-intent.it.test.ts` (`dockerAvailable`/`describe.skip`, `startPg`, `seed`, `buildApp` з `MockSecretsProvider`, `MockGitHubClient`, `MockGitClient`, `MockEmbedder`, `llm: { openai: MockLLMProvider, openrouter: MockLLMProvider }`): вставити repo + PR у seed-workspace, `pr_files` усіх п'яти ролей (зокрема `pnpm-lock.yaml`, `README.md`, `vitest.config.ts`, `src/app.test.ts`, `src/app.ts`), два рев'ю одного `agentId` (`createdAt` явно: старіше зі знахідкою на рядку 5, новіше — 9 і dismissed 12) і рев'ю іншого агента. Перевірити: `200`; `SmartDiff.parse(res.json())` не кидає; ролі груп = `['core','tests','wiring','docs','boilerplate']`; lock-файл у `boilerplate`; `src/app.ts` → `finding_lines: [9]`; `split_suggestion = { too_big: false, total_lines: Σ, proposed_splits: [] }`; PR без рев'ю → групи є, усі `finding_lines` порожні (групування до першого рев'ю); жоден `MockLLMProvider` не має `calls` (модель не викликано); невідомий uuid → `404`; `not-a-uuid` → `422`.
- [ ] `cd server && pnpm exec vitest run test/smart-diff.it.test.ts` → FAIL (404 маршруту). **Потрібен Docker**; без нього файл пропуститься — тоді позначити «не вдалося запустити тут», не «пройшло».
- [ ] Реалізувати репозиторій, геттер контейнера, DTO, маршрут.
- [ ] Той самий it-тест → PASS; `pnpm typecheck` → 0; `pnpm lint` → 0 warnings; `check-layers.mjs` → «0 new violations (40 known)»; hermetic `pnpm exec vitest run --exclude '**/*.it.test.ts'` → лише відомі 8 падінь.

### Task 5: Клієнт — хук `usePrSmartDiff`, ключ запиту, інвалідації
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `security`, `react-testing-library`
**Files:**
- Modify: `client/src/lib/hooks/query-keys.ts` (`prSmartDiff: (prId: Id) => ["pr-smart-diff", prId] as const` у секції «reviews / runs of one PR»)
- Create: `client/src/lib/hooks/smart-diff.ts`
- Modify: `client/src/lib/hooks/index.ts` (`export * from "./smart-diff";`)
- Modify: `client/src/lib/hooks/reviews.ts` (інвалідація `prSmartDiff` у `refreshAfterRun`, `useFindingAction.onSuccess` (коли є `prId`), `useDeleteRun.onSuccess`, `useDeleteReview.onSuccess`)
- Test: `client/src/lib/hooks/query-keys.test.ts`, Create: `client/src/lib/hooks/smart-diff.test.tsx`
**Consumes:** Task 1 (тип `SmartDiffResponse`), Task 4 (маршрут)
**Produces:**
```ts
/** Deterministic grouping of the PR's files by role + finding lines (no model call). */
export function usePrSmartDiff(prId: string | null | undefined) // useQuery({ queryKey: queryKeys.prSmartDiff(prId),
//   queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`), enabled: !!prId })
```

- [x] Тести (падають): `query-keys.test.ts` — `queryKeys.prSmartDiff("p1")` → `["pr-smart-diff","p1"]`; `smart-diff.test.tsx` (каркас `stubApi`/`setup` як у `lib/hooks/intent.test.tsx`): хук робить `GET /pulls/p1/smart-diff` і віддає дані; з `prId = null` запиту немає; `useRefreshPrRuns("p1").refreshAfterRun()` інвалідує `prSmartDiff("p1")` (повторний GET); успішний `useFindingAction().mutate({ findingId, action: "dismiss", prId: "p1" })` інвалідує його ж.
- [ ] `cd client && pnpm exec vitest run src/lib/hooks` → FAIL.
- [x] Реалізувати.
- [x] Той самий прогін → PASS; `pnpm typecheck` → 0.

### Task 6: Спільний diff-viewer — слот карток знахідок і блок «поза diff»
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `typescript-expert`, `react-testing-library`
**Files:**
- Modify: `client/src/components/diff-viewer/helpers.ts` (`DiffFinding.id: string`)
- Create: `client/src/components/diff-viewer/findings.ts` (тип слота + чисті хелпери)
- Create: `client/src/components/diff-viewer/FindingCards/FindingCards.tsx`, `FindingCards/index.ts` (рейка карток під рядком і блок «поза diff» з необов'язковим заголовком)
- Modify: `client/src/components/diff-viewer/CodeLine/CodeLine.tsx` (`children` — під рядком, перед GitHub-тредами)
- Modify: `client/src/components/diff-viewer/FileCard/FileCard.tsx` (розбиття карток за рядками, блок у кінці файла)
- Modify: `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx` (проп `findingCards`, `key={f.path}` замість індексу)
- Modify: `client/src/components/diff-viewer/index.ts` (експорт `type DiffFindingApi`)
- Modify: `client/src/components/diff-viewer/styles.ts` (стиль рейки/блоку, якщо `cs.thread`/`cs.outdatedWrap` не підходять)
- Modify: `client/messages/en/shell.json` (`diffViewer.findingsOutsideDiff`: `"{count, plural, one {# finding outside the diff} other {# findings outside the diff}}"`)
- Test: `client/src/components/diff-viewer/helpers.test.ts` (фікстура `f()` + `id`), Create: `client/src/components/diff-viewer/findings.test.ts`, Modify: `client/src/components/diff-viewer/FileCard/FileCard.test.tsx`
**Consumes:** —
**Produces:**
```ts
// findings.ts
/** Inline finding cards: the caller (a route) renders the card, so the viewer never imports route code. */
export interface DiffFindingApi {
  /** False hides the cards and the "outside the diff" block; bar, label and dots stay. */
  showCards: boolean;
  /** Render prop: the card of one finding (returns an element, e.g. <FindingCard/>). */
  renderCard: (findingId: string) => React.ReactNode;
}
/** Findings anchored to a rendered new-side line (key `RIGHT:<startLine>`, same as `keysForLine`) vs. the rest. */
export function partitionFindings(fileFindings: DiffFinding[], renderedKeys: Set<string>):
  { byKey: Map<string, DiffFinding[]>; offDiff: DiffFinding[] };
```
Деталі: ключ будувати наявним `lineKey("RIGHT", startLine)` з `comments.ts`; у `FileCard` множину `renderedKeys` рахувати один раз і для тредів, і для знахідок (зараз вона в `useMemo` для коментарів). Картки під рядком — лише коли `findingCards?.showCards`; у межах рядка — порядок `findingsForFile` (найсерйозніші першими), `key` — `finding.id`. Блок «поза diff» — після рядків, перед `OutdatedComments`; для файла без патча (`lines.length === 0`) усі знахідки йдуть у блок. Наявні смужка (`s.findingBar`), підпис (`FindingLabel`) і крапка (`file-finding-dot`) не змінюються — це вже покриває P2 «смужка й підпис» і P1 «крапка». Viewer лишається без «review vocabulary» маршруту: він не знає `FindingRecord`, лише `DiffFinding` + `renderCard`.

- [x] Тести (падають): `findings.test.ts` — знахідка на `add`-рядку і на `ctx`-рядку потрапляє в `byKey` під `RIGHT:n`; знахідка, чий `startLine` лише на `del`-боці або поза хунками, — в `offDiff`; порожній `renderedKeys` → усе в `offDiff`. `FileCard.test.tsx` (додати `id` у `FINDING`, `renderCard` — стаб `(id) => <div>card {id}</div>`): картка з'являється одразу після рядка `start_line`; знахідка на рядку 99 — у блоці з заголовком «1 finding outside the diff»; `showCards: false` ховає обидва, а крапка і підпис `blocker` лишаються; без `findingCards` поведінка як зараз (наявні два тести зелені).
- [ ] `cd client && pnpm exec vitest run src/components/diff-viewer` → FAIL.
- [x] Реалізувати.
- [x] Той самий прогін → PASS; `pnpm typecheck` → 0 (компілятор покаже всі місця, де створюється `DiffFinding` без `id` — зараз лише `DiffTab.tsx`, його правка в Task 8: тимчасово додати там `id: f.id`, щоб typecheck був зеленим); `pnpm lint` → 0 (зокрема жодного імпорту з `src/app` у `components/`).

### Task 7: Компонент груп `SmartDiffGroups`
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `react-testing-library`
**Files:**
- Create: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/_components/SmartDiffGroups/SmartDiffGroups.tsx`
- Create: `…/SmartDiffGroups/{index.ts,constants.ts,styles.ts}`
- Modify: `client/messages/en/prReview.json` (секція `smartDiff`)
- Test (Create): `…/SmartDiffGroups/SmartDiffGroups.test.tsx`
**Consumes:** Task 1 (тип `SmartDiffRole`)
**Produces:**
```ts
export interface SmartDiffFileGroup { role: SmartDiffRole; files: PrFile[]; filesWithFindings: number }
export function SmartDiffGroups(props: {
  groups: SmartDiffFileGroup[];
  /** False before the first review: no `● N` on the headers. */
  showCounts: boolean;
  /** Slot: the file cards of one group (DiffTab passes a DiffViewer). Called only for expanded groups. */
  renderFiles: (files: PrFile[]) => React.ReactNode;
}): JSX.Element
// constants.ts
export const ROLE_LABEL_KEY: Record<SmartDiffRole, string>   // "smartDiff.coreLabel" … "smartDiff.boilerplateLabel"
export const COLLAPSED_BY_DEFAULT: ReadonlySet<SmartDiffRole> // docs, boilerplate
```
Заголовок групи — `<button type="button" aria-expanded>`: шеврон, підпис ролі, далі (якщо `showCounts`) `●` + N з `title`/`aria-label` = `smartDiff.filesWithFindings` (червона `var(--crit)` при N > 0, `var(--text-muted)` при 0), далі `smartDiff.filesCount`. Згорнута група не викликає `renderFiles`; розгорнута — файли всередині відкриваються за правилом `FileCard` (знахідки або ≤ `AUTO_EXPAND_MAX_LINES`). Стан згортання — локальний у приватному під-компоненті групи (у тому ж файлі; один експортований компонент на файл). `position: sticky` додається в Task 9, не тут.
Ключі `prReview.json` → `smartDiff`: додати `testsLabel: "Tests"`, `docsLabel: "Docs"`, `smartOrder: "Smart order"`, `originalOrder: "Original order"`, `reviewNotRun: "Review not run yet — finding counts appear after Run review."`, `filesWithFindings: "{count, plural, one {# file with findings} other {# files with findings}}"`, `unavailable: "Smart order is unavailable — showing the original order."`; `filesCount` перевести на `"{count, plural, one {# file} other {# files}}"` (ключ ніде в коді ще не використовується — перевірено `git grep`). Наявні `coreLabel`/`wiringLabel`/`boilerplateLabel` не змінювати.

- [x] Тест (падає), провайдер з `prReview`, `renderFiles` — стаб, що рендерить шляхи: п'ять груп у порядку вхідного масиву з підписами `Core`, `Tests`, `Wiring`, `Docs`, `Boilerplate` і «N files»; файли `docs` і `boilerplate` не видно, доки не клікнути заголовок (і навпаки для `core`); клік по `Core` згортає групу; `showCounts: true` → `aria-label` «1 file with findings» на крапці групи з N = 1 і «0 files with findings» на інших; `showCounts: false` → жодної крапки.
- [ ] `cd client && pnpm exec vitest run SmartDiffGroups` → FAIL.
- [x] Реалізувати.
- [x] Тест → PASS; `pnpm typecheck` → 0; `pnpm lint` → 0.

### Task 8: `DiffTab` — Smart / Original, картки знахідок, порожній стан
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `next-best-practices`, `security`, `react-testing-library`
**Files:**
- Modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/DiffTab.tsx`
- Create: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/helpers.ts`
- Create: `client/src/app/repos/[repoId]/pulls/[number]/_components/DiffTab/styles.ts` (якщо потрібні стилі: рядок порожнього стану, група кнопок)
- Modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx` (проп `reviewed`)
- Test (Create): `…/DiffTab/helpers.test.ts`, `…/DiffTab/DiffTab.test.tsx`
**Consumes:** Task 5 (`usePrSmartDiff`, інвалідації), Task 6 (`DiffFindingApi`, `DiffFinding.id`), Task 7 (`SmartDiffGroups`, `SmartDiffFileGroup`)
**Produces:**
```ts
// DiffTab/helpers.ts
/** Non-dismissed findings → diff markers (colour, icon, label from SEV and diff.findingLabel). */
export function toDiffFindings(findings: FindingRecord[], label: (severity: Severity) => string): DiffFinding[];
/** Smart-diff groups joined with pr.files (patch comes from pr.files); null when a pr.files path is missing in the response. */
export function groupFiles(files: PrFile[], smart: SmartDiffResponse): SmartDiffFileGroup[] | null;
// DiffTab props: + reviewed: boolean   (PrDetailView: reviewed={(reviews ?? []).length > 0})
```
Логіка `DiffTab`:
- Наявний маппінг `FindingRecord → DiffFinding` перенести в `toDiffFindings` і додати `id: f.id` (без зміни поведінки: dismissed відсіюються, `SEVERITY_ORDER`, `SEV`, `diff.findingLabel.*`).
- Картки: `findingCards: DiffFindingApi = { showCards: showComments, renderCard }`, де `renderCard(id)` бере `FindingRecord` з мапи за `id` і повертає `<FindingCard f={…} defaultExpanded pending={action.isPending} onAction={(act) => action.mutate({ findingId: id, action: act, prId: prId ?? undefined })} />` (`useFindingAction` з `lib/hooks/reviews`; імпорт `FindingCard` з `../FindingCard` — у межах маршруту). `FindingCard` читає `usePrContext` — провайдер уже дає `PrDetailView`.
- Перемикач показу (A4): `useState(true)`; кнопка, коли `commentCount + inlineCardCount > 0` (картки = знахідки з `toDiffFindings`, чий шлях є в `files`); у підписі — сума.
- Перемикач порядку (A7): дві `Button kind="ghost" size="sm"` з `active` і `aria-pressed` у правому слоті `SectionLabel`, поруч із кнопкою коментарів; тексти `smartDiff.smartOrder`/`smartDiff.originalOrder`.
- Режим Smart: `usePrSmartDiff(prId)`; завантаження → `Skeleton` з `@devdigest/ui`; помилка або `groupFiles(...) === null` → Original order + рядок `smartDiff.unavailable` (A8); інакше `<SmartDiffGroups groups={…} showCounts={reviewed} renderFiles={(fs) => <DiffViewer files={fs} commenting={commenting} findings={diffFindings} findingCards={findingCards} />} />`. `filesWithFindings` — з `finding_lines.length > 0` відповіді сервера.
- Режим Original: `<DiffViewer files={files} …/>` як зараз (порядок `pr.files`).
- `!reviewed` → рядок `smartDiff.reviewNotRun` під заголовком секції (в обох режимах).
- Компонент тримати в межах ~200 рядків: чисті функції — у `helpers.ts`, групи — у `SmartDiffGroups`.

- [x] Тести (падають): `helpers.test.ts` — `groupFiles` зберігає порядок груп і файлів відповіді, підставляє `patch` з `pr.files`, рахує `filesWithFindings`, повертає `null`, коли шляху з `pr.files` немає у відповіді; зайві шляхи відповіді ігноруються; `toDiffFindings` відкидає dismissed і несе `id`. `DiffTab.test.tsx` — справжній `QueryClient`, `fetch` застаблено (`GET /pulls/p1/comments` → `[]`, `GET /pulls/p1/smart-diff` → групи `core`+`boilerplate`, `POST /findings/f1/accept` → `{ finding }`), провайдер з `prReview` і `shell`; сценарії: (1) Smart за замовчуванням: видно заголовки `Core` і `Boilerplate`, lock-файл прихований до кліку, `● 1` на `Core`; під рядком `start_line` у `src/app.ts` — картка з severity, заголовком і поясненням; клік **Accept** → викликано `POST /findings/f1/accept`; клік «Hide comments (1)» ховає картку, крапка файла лишається; (2) «Original order» → файли в порядку `pr.files`, заголовків груп немає; (3) `reviewed={false}` → текст «Review not run yet…» і жодної крапки групи; відповідь без одного з файлів → Original order + «Smart order is unavailable…».
- [ ] `cd client && pnpm exec vitest run DiffTab` → FAIL.
- [x] Реалізувати `DiffTab`, `helpers.ts`, проп `reviewed` у `PrDetailView`.
- [x] Тест → PASS; `pnpm typecheck` → 0; `pnpm lint` → 0; повний `pnpm test` → зелений (зокрема `FindingCard`, `FindingsPanel`, `OverviewTab` без змін).

### Task 9: Липкий заголовок групи (P3)
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `typescript-expert`
**Files:**
- Modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailHeader/PrDetailHeader.tsx` (проп `ref?: React.Ref<HTMLDivElement>` на кореневий `<div style={s.root}>`)
- Create: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/useElementHeight.ts`
- Modify: `client/src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView/PrDetailView.tsx` (ref на хедер; CSS-змінна `--pr-header-h` на `div style={s.content}`)
- Modify: `…/DiffTab/_components/SmartDiffGroups/styles.ts` (заголовок групи: `position: "sticky"`, `top: "var(--pr-header-h, 0px)"`, `zIndex: 4` — нижче за хедер PR з `zIndex: 5`, непрозорий `background: "var(--bg-primary)"`)
**Consumes:** Task 7
**Produces:** `useElementHeight(ref: React.RefObject<HTMLElement | null>): number` — висота елемента через `ResizeObserver` (зовнішня система → `useEffect` з `disconnect()` у cleanup; у jsdom `ResizeObserver` уже поліфілено в `src/test/setup.ts`).
Чому так: прокручується `<main overflow: auto>` з `vendor/ui/shell/AppFrame.tsx`, а хедер PR (`PrDetailHeader/styles.ts`, `position: sticky; top: 0; zIndex: 5`) займає верх змінної висоти (заголовок, банер «closed», вкладки) — з `top: 0` заголовок групи сховався б під ним. Обгортати хедер у `div` не можна: це зламає його власний sticky.

- [x] Реалізувати (тесту jsdom тут немає сенсу — sticky не рахується без layout; перевірка — у браузері, Task 10).
- [x] `cd client && pnpm typecheck` → 0; `pnpm lint` → 0; `pnpm test` → зелений.

### Task 10: Наскрізна перевірка
- [ ] Корінь: `node scripts/check-shared-sync.mjs` → «in sync (12 files, 5 known-diverged in baseline)»; `node .claude/skills/onion-architecture/scripts/check-layers.mjs` → «0 new violations (40 known)».
- [ ] `server/`: `pnpm typecheck` → 0; `pnpm lint` → 0 warnings; `pnpm exec vitest run --exclude '**/*.it.test.ts'` → лише 8 відомих падінь (45 файлів); `pnpm exec vitest run .it.test --no-file-parallelism` (**Docker**) → 0 failed, 0 skipped (+1 файл до базових 19).
- [ ] `client/`: `pnpm typecheck` → 0; `pnpm lint` → 0 warnings; `pnpm test` → усе зелене.
- [ ] `git status` → змінено лише файли з цього плану; `server/src/db/migrations/**`, `vendor/ui/**`, інші файли `vendor/shared` не змінені.
- [ ] Жива перевірка (необов'язкова; **Docker** + запущений стек; якщо не вдалося — так і написати): за рецептом `server/INSIGHTS.md` «Перевірка вживу без dev-бази» (або dev-стек, перевіривши, що процес на :3001 стартував після змін), реальний PR із клоном: Files changed → групи в порядку ролей, `docs`/`boilerplate` згорнуті, заголовок групи липне під хедером PR при прокручуванні; Original order — порядок GitHub; Run review → після завершення (вкладка Agent runs) повернутися на Files changed → `● N`, крапки й картки з'явились без перезавантаження; Accept/Dismiss у картці змінюють стан (Dismiss прибирає картку, A6); перемикач коментарів ховає картки. Перед відкриттям сторінки — `pnpm typecheck` у `client/` (INSIGHTS: зламаний імпорт кладе весь `next dev`).
- [ ] e2e `05-pr-diff` не змінювався й має лишитися зеленим (сид-файли — усі `core`, група розгорнута); запуск `./scripts/e2e.sh` — лише якщо доступний `agent-browser` (див. `server/INSIGHTS.md`: тут раніше не запускався).

## Verification
| Command | Run in | Needs Docker | Expected |
|---|---|---|---|
| `node scripts/check-shared-sync.mjs` | корінь | no | «vendor/shared in sync (12 files, 5 known-diverged in baseline)», exit 0 |
| `node .claude/skills/onion-architecture/scripts/check-layers.mjs` | корінь | no | «Onion layers OK — 0 new violations (40 known…)» |
| `pnpm typecheck` | `server/` | no | 0 помилок |
| `pnpm lint` | `server/` | no | 0 errors, 0 warnings |
| `pnpm exec vitest run test/contracts.test.ts test/smart-diff-classify.test.ts test/smart-diff-service.test.ts` | `server/` | no | PASS |
| `pnpm exec vitest run --exclude '**/*.it.test.ts'` | `server/` | no | лише 8 відомих падінь (`indexer-pipeline` ×6, `git-adapter-safety` ×2) |
| `pnpm exec vitest run test/smart-diff.it.test.ts` | `server/` | **yes** | PASS (skipped = «не вдалося запустити тут») |
| `pnpm exec vitest run .it.test --no-file-parallelism` | `server/` | **yes** | 0 failed, 0 skipped |
| `pnpm typecheck` | `client/` | no | 0 помилок |
| `pnpm lint` | `client/` | no | 0 errors, 0 warnings |
| `pnpm test` | `client/` | no | усе зелене |

## Out of scope
- `pseudocode_summary` («What this does») і реальні `proposed_splits` / `too_big` — потребують моделі (spec «Не цілі»); `too_big` завжди `false`, банер `largeTitle` не показується.
- Будь-які зміни вкладки Agent runs (`FindingsTab`, `FindingsPanel`, `ReviewRunAccordion`, `RunStatus`).
- Використання `classifyFile` у збиранні промпта (L08) — лише гарантуємо, що функція чиста й імпортується з `reviews/domain.ts`.
- Лагодження гонки `RunStatus.onDone` (відкрите питання в `client/INSIGHTS.md`) і оновлення лічильників, якщо користувач чекає завершення рев'ю прямо на Files changed (`refreshAfterRun` викликає лише Agent runs).
- Новий e2e-сценарій для груп; оновлення mermaid-діаграм API в `server/README.md`/`client/README.md` (може зробити `doc-writer`).
- Опис PR і демо-відео — власник.

## Risks
- **Семантика патернів (A2)** може не збігтися з очікуванням власника для `dist/**`/`build/**` у підпакетах. Обмеження: усе в одному `constants.ts`, рішення зафіксоване тестом — зміна = правка двох рядків і таблиці.
- **Розбіжність `pr_files` і `pr.files`:** `GET /pulls/:id` оновлює `pr_files` з GitHub, а smart-diff читає збережене. Запит smart-diff стартує лише після того, як `DiffTab` змонтовано (деталь PR уже завантажено й записано), а `groupFiles` при неповному покритті переходить на Original order (A8) — файл не загубиться.
- **Дві реалізації «найновіше рев'ю кожного агента»** (сервер `latestFindingRefs`, клієнт `latestFindingsPerAgent`): лічильник групи (сервер) і крапка/картки (клієнт) можуть на мить розійтися між двома рефетчами. Обидва запити інвалідуються разом (Task 5); семантику описано в коментарях обох функцій — міняти лише разом.
- **Зміна дефолту перемикача коментарів (A4)** робить GitHub-треди видимими за замовчуванням. Якщо власник проти — один `useState` у `DiffTab`, але тоді P1 потребуватиме кліку.
- **Live update після Run review** покладається на `refreshAfterRun` з відомою гонкою `RunStatus` (рев'ю може записатися після закриття SSE). Наслідок — рідкісний застарілий лічильник до наступного рефетчу; не регресія, той самий механізм, що в Agent runs.
- **Sticky-зсув (Task 9)** не перевіряється vitest; якщо в браузері виявиться проблема — задача незалежна, решта плану від неї не залежить.

## Open questions
- Підтвердити A2: `dist/**`, `build/**`, `docs/**`, `e2e/**` — лише від кореня репозиторію (як написано в spec), чи на будь-якій глибині (`**/dist/**`)? Не блокує: план реалізує дослівне прочитання spec.
- Підтвердити A4: перемикач коментарів за замовчуванням «показано» (і GitHub-треди, і картки). Не блокує.

## For reviewers
- **Architecture:** (1) use case у легасі-модулі `reviews` у власних файлах (`smart-diff-service.ts`, `repository/smart-diff.repo.ts`, `SmartDiffDeps`) — свідомий вибір модуля через L08-споживача (A1); (2) `reviews/constants.ts` імпортується з `domain.ts` — файл лише з даними й type-only імпортом контракту, тобто доменне кільце, хоча таблиця скіла не називає `constants.ts`; (3) вибір «найновішого рев'ю агента» — у domain, не в SQL; (4) на клієнті спільний `components/diff-viewer` рендерить картку маршруту лише через render-prop `DiffFindingApi.renderCard` і `children`-слот `CodeLine` — без імпорту з `app/`; (5) `SmartDiffGroups` вкладено в `DiffTab/_components/` (один споживач), `useElementHeight` — у теці `PrDetailView`; (6) дублювання семантики `latestFindingsPerAgent` сервер/клієнт.
- **Security:** новий `GET /pulls/:id/smart-diff` — uuid-валідація параметра, перевірка належності PR до workspace перед будь-яким читанням (404), лише читання, без LLM і без зовнішніх викликів; шляхи файлів (контролює автор PR) матчаться лише константними патернами з якорями, без побудови `RegExp` з даних і без вкладених квантифікаторів; текст знахідок (вивід моделі за недовіреним diff) рендериться наявним `FindingCard` через `Markdown` з `@devdigest/ui`; нових збережених даних і секретів немає.

## Owner decisions (2026-12-10) — override assumptions above
- **A2 changed.** Directory patterns `dist/**`, `build/**`, `docs/**`, `e2e/**` match the directory **at any depth** (as a whole path segment): `client/dist/app.js` → `boilerplate`, `server/build/x.js` → `boilerplate`, `client/docs/a.png` → `docs`, `packages/x/e2e/a.ts` → `tests`. `.github/**` and `.claude/**` likewise at any depth. Reason: generated output in sub-packages is boilerplate too. Accepted consequence: `src/build/compiler.ts` → `boilerplate`; pin it in the table as a known trade-off. Patterns without `/` still match the basename. Update the Task 2 table accordingly (in the old A2 the anchored cases led to `core`).
- **A4 confirmed:** the show/hide comments toggle defaults to "shown".
- **A5 changed:** after a review, a group header shows `● N` **only when N > 0** (a group with no findings shows just "N files", as in the prototype). The "review not run yet" empty state stays as written.

## After review (2026-12-10)
- **architecture-reviewer F1 (minor) — fixed.** The Smart Diff rules (`SMART_DIFF_ROLE_ORDER`, `SMART_DIFF_RULES`, `SMART_DIFF_FALLBACK_ROLE`) moved from `reviews/constants.ts` to `reviews/domain/smart-diff-rules.ts`, so `depcruise`'s `DOMAIN` purity rules cover the file the classifier depends on. It is still the single constants file for patterns and role order (spec P2). `reviews/constants.ts` is back to its HEAD state.
- The client's `latestFindingsPerAgent` now has the same "change both together" note as the server's `latestFindingRefs`.
- **Plan text superseded by the code (plan-verifier open questions):** Task 7's zero marker follows the A5 override (`● N` only when N > 0). Task 9's `useElementHeight` takes the element (held in state through a callback ref), not a `RefObject`, because the PR header mounts only after loading.
