# Smart Diff — специфікація (M3, друга половина)

Записано 2026-12-10 з умови завдання курсу (L03). Затверджено власником як вхід для `planner`.

## Навіщо
Вкладка **Files changed** показує файли в порядку GitHub: lock-файл стоїть поруч із бізнес-логікою. Знахідки агента
живуть окремо, на вкладці **Agent runs**, тож щоб зіставити знахідку з кодом, доводиться стрибати між вкладками.
Smart Diff (1) сортує файли PR за роллю і (2) показує результат рев'ю прямо в diff.

## Ролі й порядок
`core` → `tests` → `wiring` → `docs` → `boilerplate`.

Класифікація — за шляхом, **перше правило, що збіглося, виграє** (порядок перевірки ≠ порядок показу):
1. `boilerplate` — `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `dist/**`, `build/**`,
   `**/__snapshots__/**`, `*.snap`, `*.generated.*`, `*.min.js`.
2. `tests` — `**/*.test.ts(x)`, `**/*.it.test.ts`, `**/*.spec.ts`, `**/test/**`, `**/tests/**`, `**/__tests__/**`, `e2e/**`.
3. `wiring` — `index.ts`/`index.js` (barrel), `*.config.*`, `tsconfig*.json`, `.eslintrc*`, `.env*`,
   `docker-compose*.yml`, `.github/**`, `.claude/**`.
4. `docs` — `**/*.md`, `docs/**`, `README*`, `CHANGELOG*`, `LICENSE`.
5. `core` — усе інше.

Спірні випадки (обов'язково в таблиці тестів класифікатора):
- `src/__tests__/__snapshots__/x.snap` → `boilerplate` (снапшоти вище за тести).
- `.claude/skills/security/SKILL.md` → `wiring` (markdown задає поведінку агента; `.claude/**` вище за docs).
- `e2e/README.md` → `tests` (рішення: лишаємо стартовий порядок — README тестового пакета належить до тестів).

## Рішення власника (уточнення умови)
- Групи без файлів **не показуються** (як у прототипі); тестовий PR містить файли всіх п'яти ролей, тож на демо видно п'ять груп.
- «Знахідки» для diff = знахідки **найновішого рев'ю кожного агента** (та сама семантика, що вже має
  `latestFindingsPerAgent` на клієнті); dismissed-знахідки не позначаються й не рахуються.
- Лічильник на заголовку групи = кількість **файлів** групи, що мають хоча б одну знахідку (не кількість знахідок).
- Групування — детерміноване, без виклику моделі; працює ще до першого рев'ю.

## Що вже є (не писати з нуля)
- `GET /pulls/:id` → `files[]` (`PrFile`: `path`, `additions`, `deletions`, `patch|null`).
- `GET /pulls/:id/reviews` → рев'ю з `findings[]` (`file`, `start_line`, `end_line`, `severity`, `title`, `rationale`,
  `suggestion`, `confidence`, `accepted_at`, `dismissed_at`); прив'язка рядка — `start_line`.
- Клієнт: `usePrReviews(prId)`, `useFindingAction()` у `client/src/lib/hooks/reviews.ts`.
- Контракт `SmartDiff` у `{server,client}/src/vendor/shared/contracts/brief.ts`, `SmartDiffResponse` у `review-api.ts`.
- Diff: `DiffTab` → `DiffViewer` → `FileCard` (згортання, `AUTO_EXPAND_MAX_LINES`, лічильник коментарів у шапці),
  `parsePatch`, `comments.ts` (`keysForLine`, `partitionThreads`), `CodeLine`; уже є позначки рядків знахідок
  (`DiffFinding`, `findingsByLine`).
- `FindingCard` у `app/repos/[repoId]/pulls/[number]/_components/FindingCard/`.
- `SEV`, `SeverityBadge` у `client/src/vendor/ui/primitives/Badge.tsx`.
- Рядки: `client/messages/en/prReview.json`, ключ `smartDiff`.

## Обсяг робіт
1. **Класифікатор** — чиста функція `classifyFile(path): SmartDiffRole` у серверному модулі (без HTTP, імпортується
   окремо — на L08 стане фільтром перед збіркою промпта); патерни й порядок ролей — в одному `constants.ts`.
   Спершу таблиця тестів «шлях → роль», потім реалізація.
2. **Контракт** — `SmartDiffRole` розширити до п'яти значень в обох копіях `brief.ts` (ідентично);
   `testsLabel`, `docsLabel` у `prReview.json`.
3. **Роут** `GET /pulls/:id/smart-diff` — файли PR + знахідки (див. рішення вище) → групи у фіксованому порядку ролей,
   `finding_lines` з `start_line`, `split_suggestion = { too_big: false, total_lines: Σ(additions+deletions), proposed_splits: [] }`.
   Відповідь валідується контрактом `SmartDiff`.
4. **Групи на Files changed** — заголовок ролі з підписом і «N files»; `docs` і `boilerplate` згорнуті за замовчуванням,
   решта — за наявним `AUTO_EXPAND_MAX_LINES`. Перемикач **Smart order / Original order** (Original = порядок GitHub).
5. **Знахідки в diff** — три місця:
   - заголовок групи: `● N` (червона крапка й число) перед «N files»;
   - шапка файла: крапка без числа поруч зі шляхом (окремо від лічильника GitHub-коментарів);
   - під рядком `start_line`: картка знахідки як на Agent runs — severity, заголовок, пояснення, Accept / Dismiss
     (перевикористати `FindingCard` або спрощену копію); рядок позначений кольоровою смужкою зліва й підписом справа
     (`CRITICAL`→`blocker`, `WARNING`→`warning`, `SUGGESTION`→`suggestion`).

## Критерії приймання
### P1 — блокують здачу
- Files changed показує п'ять груп у порядку `core` → `tests` → `wiring` → `docs` → `boilerplate`, кожна з підписом ролі й кількістю файлів.
- Lock-файл класифіковано як `boilerplate`; `docs` і `boilerplate` при відкритті згорнуті.
- Після Run review на заголовку групи видно лічильник файлів зі знахідками.
- На картці файла зі знахідками видно крапку-індикатор.
- У розгорнутому файлі під потрібним рядком видно коментар зі знахідкою: severity, заголовок і пояснення.
- Перемикач Original order повертає звичний порядок GitHub.
- (Здача) Відкритий PR з описом реалізації та демо-відео — робить власник.

### P2 — бажані
- Патерни й порядок ролей в одному файлі констант; юніт-тест класифікатора на таблицю «шлях → роль» із трьома спірними випадками.
- Роут віддає відповідь, що проходить `SmartDiff`; enum розширено в обох копіях `brief.ts`.
- Перегляд Smart Diff не викликає модель; групування працює до першого рев'ю.
- Рядок зі знахідкою має кольорову смужку й підпис severity.
- Accept / Dismiss у коментарі працюють і змінюють стан знахідки.
- Знахідка, чий рядок не потрапив у патч, показана окремим блоком у кінці файла.
- Коментарі-знахідки ховаються тим самим перемикачем, що й коментарі GitHub.
- Опис PR називає використаних субагентів і що перевірив `plan-verifier`.

### P3 — побажання
- Заголовок групи липне до верху при прокручуванні.
- Коментар зі знахідкою згортається в один рядок.
- Порожній стан «рев'ю ще не запускали» замість нульових лічильників.
- Лічильники й індикатори оновлюються після Run review без перезавантаження.
- Підписи — з `prReview.json` (`smartDiff`), не хардкод.

## Не цілі
- Зміна вкладки Agent runs.
- `pseudocode_summary` («What this does») і реальні `proposed_splits` — вимагають моделі, поза обсягом.
- Використання класифікатора у збірці промпта (L08).
