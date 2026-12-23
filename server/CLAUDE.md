# server — Fastify API + Postgres (`@devdigest/api`, :3001)

Імпорт репозиторіїв і PR, індексація (`repo-intel`), агенти, запуск рев'ю. Корінь проєкту: [../CLAUDE.md](../CLAUDE.md).

## Стек
Fastify 5 (helmet, cors, rate-limit, `fastify-sse-v2`) · Drizzle ORM · `postgres` · Zod + `fastify-type-provider-zod` · pino · vitest + testcontainers. pnpm.

## Команди
- `pnpm dev` — API на :3001 (`scripts/dev-watch.mjs`: перезапуск лише коли змінився вміст `src/` чи `reviewer-core/src`) · `pnpm build` / `pnpm typecheck` (охоплює й `test/`, через `tsconfig.test.json`)
- `pnpm lint` — ESLint (`eslint.config.mjs`); межі як помилки, без винятків: `platform`/`adapters`/`db` не імпортують `modules` і корінь композиції (`container.ts`, `app.ts`); модуль не імпортує сусідній модуль (лише `_shared`) і не імпортує `adapters` — адаптер приходить через контейнер як порт.
- `pnpm db:generate` — нова міграція зі змін `src/db/schema/` · `pnpm db:migrate` · `pnpm db:seed` (ідемпотентний)
- `pnpm test`; лише hermetic: `pnpm exec vitest run --exclude '**/*.it.test.ts'`; лише з БД: `pnpm exec vitest run .it.test` (потрібен Docker)

## Карта (`src/`)
- `modules/<name>/` — фіча = Fastify-плагін (`routes.ts`, `service.ts`, `repository.ts`); реєструється статично в `modules/index.ts`.
  Є: `repos` `pulls` (разом із ручним `POST /repos/:id/poll`) `reviews` `agents` `settings` `workspace` `repo-intel`
  `ci` (експорт агента в GitHub Actions і забирання артефактів запусків; бандл runner'а — з `agent-runner/dist`).
  Запити Drizzle — лише в `repository.ts`; хендлер маршруту бере контекст і викликає сервіс або репозиторій.
- `container.ts` — DI-контейнер (корінь композиції, поруч з `app.ts`).
- `platform/` — config, errors, SSE, jobs, run-logger, model-router; порти (`ports.ts`) і чисті функції без I/O (`diff-parser.ts`, `code-extract.ts`, `source-scope.ts`). Модулів не імпортує.
- `adapters/` — порти назовні: llm, github, git, astgrep, tokenizer, secrets, embedder, depgraph. Моки — `adapters/mocks.ts`.
- `db/` — `schema/*.ts`, `migrations/`, `seed.ts`, `defaults.ts` (спільні константи seed і auth). · `vendor/shared` — Zod-контракти.
- Серце рев'ю: `modules/reviews/run-executor.ts` → `reviewer-core`.

## Конвенції (не дефолтні)
- Схема-first: Zod-схема роуту одночасно валідує запит і серіалізує відповідь; невалідне → 422 до хендлера. Не писати `Schema.parse(req.body)` руками.
- Сервіси беруть залежності з DI-контейнера, не імпортують адаптери напряму — інакше не підмінити в тестах.
- Новий і змінений код модулів — за skill `onion-architecture` (`.claude/skills/onion-architecture/SKILL.md`); він суворіший за рядки цього файлу: хендлер викликає лише сервіс, сервіс не імпортує `container.ts`, `repository.ts`, `db/`, `fastify`, а залежить від портів у `ports.ts`. Перевірка: `node ../.claude/skills/onion-architecture/scripts/check-layers.mjs` — нові порушення заборонені, наявні 40 заморожено в `known-violations.json`.
- Нова фіча = новий `modules/<name>/` + рядок у `modules/index.ts`.
- Кілька записів, що мають бути разом, — в одній транзакції: репозиторії приймають `DbOrTx` (`db/client.ts`), у рев'ю — `ReviewRepository.transaction(fn)`. «Прочитав → змінив → записав» (версія агента, оновлення PR) блокує рядок через `.for('update')`.
- `completeAgentRun` повертає `false`, якщо запуск уже скасовано; `run-executor` тоді кидає `RunCancelledError`, і транзакція з рев'ю та знахідками відкочується.
- `*.it.test.ts` — з реальним Postgres; решта — hermetic.

## Gotchas
- Міграції не запускаються при старті. Без `pnpm db:migrate` будуть `relation … does not exist`.
- CLI-блоки `db:migrate`/`db:seed` визначають «я — точка входу» через `db/cli-entry.ts` (`isCliEntry`), а не порівнянням з `file://${argv[1]}` — те не працювало на Windows.
- Скасування запуску: `RunBus.complete()` не скидає прапорець скасування (раннер ще працює); його знімає `settle()` у `run-executor`, а `completeAgentRun` не переводить `cancelled` у `done`/`failed`.
- Неочікувана 5xx віддає клієнту лише `Internal error` (текст — у лозі); 4xx від Fastify — код `request_error`; невідомий маршрут — `not_found` у тому самому конверті.
- Ключі — через `SecretsProvider` (`~/.devdigest/secrets.json`), не в `AppConfig` і не в БД.
- `platform/{grounding,prompt,structured}.ts` — тонкі реекспорти з `reviewer-core`; логіку не додавати сюди.
- Repo Intel увімкнений за замовчуванням, але без індексації репо тихо деградує до ripgrep.

## Do-not-touch
- `src/db/migrations/**` — лише `pnpm db:generate`; не редагувати й не видаляти навіть застосовані файли.
- `src/vendor/shared/**` — дублюється в `client`; узгоджувати з обома копіями.

## Далі читати
- **Перед роботою** (одразу після запиту користувача) прочитай [INSIGHTS.md](INSIGHTS.md) цього модуля. **Наприкінці** запиши лише суттєве й нове і прокоментуй (`Update YYYY-MM-DD:`) записи, на які спирався, через skill `engineering-insights` (спершу перечитай файл: дубль не пиши; нема суттєвого — нічого не пиши).
[README.md](README.md) (діаграми, API map, env) · [docs/](docs/README.md) · [specs/](specs/README.md) · [INSIGHTS.md](INSIGHTS.md) · `src/modules/repo-intel/README.md`
