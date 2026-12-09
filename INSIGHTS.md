# INSIGHTS — проєкт

Живий журнал наскрізних знахідок: що неочевидно, що не спрацювало, що повторюється. Дописується skill'ом
`engineering-insights` (`.claude/skills/engineering-insights/`). Правила: тільки в потрібну секцію, один запис = одна
знахідка, дублі розширюємо, а не додаємо; застаріле видаляє людина під час консолідації. Остання ревізія: 2026-11-22.
Знахідки окремих модулів — у `server/`, `client/`, `reviewer-core/`, `e2e/` (`INSIGHTS.md`).

Формат запису: `- **<назва>** · YYYY-MM-DD · confirmed|suspected` і 1-3 рядки «симптом → причина → що робити» + доказ.

## What Works

- **Hermetic e2e на окремих портах** · 2026-11-22 · confirmed
  `./scripts/e2e.sh` піднімає ізольований стек (PG :5433, API :3101, web :3100) з ефемерною БД, не чіпаючи dev-БД. Це
  безпечний спосіб проганяти браузерні сценарії, поки основний стек працює. Доказ: `e2e/README.md`.

## What Doesn't Work

- **Покладатись на код виходу `pnpm db:migrate` на Windows** · 2026-11-22 · confirmed
  Команда завершується з 0, нічого не застосувавши (див. Recurring Errors & Fixes). Перевіряти результат напряму:
  `docker exec devdigest-postgres psql -U devdigest -c '\dt'`.
- **`pnpm` 12 для `./scripts/dev.sh`** · 2026-11-22 · confirmed
  Падає з `ERR_PNPM_IGNORED_BUILDS`; див. Tool & Library Notes.

- **Skill `engineering-insights` не викликається через інструмент Skill** · 2026-11-23 · confirmed
  `Skill("engineering-insights")` → `Unknown skill`: проєктні скіли з `.claude/skills/` не реєструються, а блок
  `[engineering-insights]` від `UserPromptSubmit`-hook у контексті сесії не з'явився. Що робити: читати
  `.claude/skills/engineering-insights/SKILL.md` напряму й виконувати кроки вручну; перевірити, що hooks справді
  завантажені (папка довірена). Доказ: помилка виклику Skill у сесії 2026-11-23.

## Codebase Patterns

- **`vendor/shared` — це дві фізичні копії, а не один пакет** · 2026-11-22 · confirmed
  `client/src/vendor/shared` і `server/src/vendor/shared` розійшлися: `diff -rq` показує відмінності в `adapters.ts` та
  `contracts/{eval-ci,knowledge,productionize,trace}.ts`. Зміну контракту робити в обох копіях і перевіряти сумісність.
  Update 2026-11-22: спосіб, що спрацював для `cost_usd` (`trace`, `review-api`, `platform`): один скрипт із однаковими
  заміною й перевіркою «рівно один збіг» для `server/…` і `client/…`, потім порівняння `git diff` обох копій (були ідентичні).
- **Чотири незалежні пакети без workspace** · 2026-11-22 · confirmed
  Кожен має свій lockfile; `server`/`client` — pnpm, `reviewer-core`/`e2e` — **npm**. Спільний код — через tsconfig path
  alias (`@devdigest/reviewer-core` → `../reviewer-core/src`), а не опубліковані модулі.

- **Seeded demo-PR `acme/payments-api#482` має порожній diff** · 2026-11-23 · confirmed
  `repos.clone_path = null` і фейковий `head_sha` → trace: «Diff ready — 0 changed file(s)». Усі три агенти відповідають
  `approve`/100 «diff is empty» і не бачать hardcoded Stripe-ключ зі сід-рев'ю (CRITICAL 0.98 `src/config.ts:12`), тож цей PR
  не міряє якість агентів. Для порівняння до/після використовуй реальний PR (`Donetello/pomrok`, є клон і diff).
  Доказ: `GET /runs/:id/trace`, `GET /pulls/:id/reviews`.

## Tool & Library Notes

- **pnpm 12 ламає install (`ERR_PNPM_IGNORED_BUILDS`)** · 2026-11-22 · confirmed
  pnpm 12 вважає ігноровані build-скрипти (esbuild, protobufjs, ssh2, cpu-features) помилкою; у pnpm 10 це лише
  попередження. Рішення: `npm i -g pnpm@10`. Доказ: вивід `./scripts/dev.sh`.
  Update 2026-12-07: pnpm 11 поводиться так само (`ERR_PNPM_IGNORED_BUILDS` наприкінці `pnpm add`), але пакети
  встановлює до помилки — код виходу ненульовий, результат на місці.

- **`pnpm add` у `server/` падає з `ERR_PNPM_UNEXPECTED_STORE`** · 2026-12-07 · confirmed
  `server/node_modules` на цій машині зібрано pnpm 11 (store `D:\.pnpm-store\v11`), а глобальний pnpm — 10 (store `v10`);
  `client/` зібрано десяткою, там усе гаразд. pnpm 10 відмовляється чіпати чужий store. Не перевстановлювати
  `node_modules` під запущеним dev-сервером: спрацювало `npx -y pnpm@11 add -D …` у `server/` (lockfile лишився
  `lockfileVersion: '9.0'`). Доказ: додавання ESLint у сесії 2026-12-07.
- **Docker-том і `down -v`** · 2026-11-22 · confirmed
  `docker compose down -v` видаляє том `devdigest_pgdata` разом з усіма репозиторіями; для «скидання» не використовувати.

- **Hooks Claude Code на Windows і частота `Stop`** · 2026-11-22 · confirmed
  Hook у `.claude/settings.json` — виконувана форма `command: "node"` + `args` (`.cmd`/`.bat` не спрацюють). `Stop` спрацьовує
  після **кожного ходу**, а не в кінці сесії, тому `insights-stop.mjs` нагадує лише раз на `session_id` і лише за наявності змін
  у коді; `SessionEnd` має тайм-аут ~1,5 с, тож для запису не годиться. Інтерактивні сесії не запускають hooks, поки
  папку не позначено довіреною. Доказ: `.claude/hooks/`, `.claude/skills/engineering-insights/references/sources.md`.

- **INSIGHTS.md захищено від перезапису hook'ом** · 2026-11-22 · confirmed
  `.claude/hooks/insights-guard.mjs` (PreToolUse) пускає лише вставки: Write мусить зберегти всі наявні рядки, `new_string`
  в Edit — містити `old_string`; руйнівні shell-команди блокуються (best effort). Свідому консолідацію дозволяє лише
  користувач файлом `.claude/hooks/ALLOW_INSIGHTS_REWRITE`. Пастка тестування: hook пропускає порожній/зламаний вхід
  (fail open), тож зламана тест-обв'язка дає хибні PASS — перевіряй, що вхід непорожній. Доказ: `references/sources.md`.

- **Макет `DevDigest Design (standalone).html` не відкрити в браузері панелі** · 2026-11-23 · confirmed
  `file://` до нього недоступний, а підняти для нього `http-server` заблокував класифікатор дозволів. Обхід: прочитати
  файл як текст — перелік артбордів дає `Grep -o` по `DCArtboard id=\"…\" label=\"…\"` (рядок ~178), назви екранів
  відповідають компонентам (`dashboard` → список PR, `pr-runs` → таймлайн, `trace-hist` → панель запуску). Вміст
  компонентів у base64, тож деталі вигляду потрібні зі скріншотів від користувача. Доказ: `specs/cost/spec.md`.
  Update 2026-11-23: спростовано в частині «потрібні скріншоти». Бандл містить `<script type="__bundler/manifest">`
  (JSON: uuid → `{mime, compressed, data}`); `data` = base64 + gzip. Розпакувавши через `zlib.gunzipSync`, отримуємо
  вихідники екранів (`screen_dashboard.jsx`, `prdetail_runs.jsx`, `screen_trace.jsx`, `primitives.jsx`) — точні колонки,
  формати й порядок елементів читаються текстом, без браузера. Роби це в тимчасовій папці, нічого не запускаючи.

- **Вихідні файли у checkout мають CRLF** · 2026-11-22 · suspected
  Файли `server/`, `client/` (код, `messages/*.json`, `vendor/shared`) з `\r\n`. Багаторядкові правки з LF-`old_string` через
  Edit-інструмент можуть не збігатися (не перевіряв прямо), тому для таких правок я користувався python-хелпером, що
  нормалізує кінці рядків і вимагає рівно один збіг. Нові файли з Write виходять LF — git це не ламає.
  Update 2026-11-23: підтверджено в `client/` (`FindingsPanel/*.ts(x)` — CRLF). На цій машині немає python (`python3` —
  заглушка Microsoft Store), тож той самий хелпер працює як `node`-скрипт: читає файл, `\r\n`→`\n`, правка з перевіркою
  «рівно один збіг», назад у `\r\n`. Нові файли після Write: `sed -i 's/\r$//; s/$/\r/'`.
  Update 2026-12-08: Edit-інструмент правив CRLF-файли без проблем (контракти `knowledge.ts`, `check-shared-sync` зелений),
  а саморобні скрипти шкодили: python-скрипт сабагента впав на кодуванні й обнулив `server/src/modules/skills/service.ts`,
  інший записав cp1252-байт `0x97` (тире) у `skills-import.it.test.ts`, після чого Edit відмовляється відкривати файл. Правити
  лише Edit/Write; після чужих правок перевіряти `new TextDecoder('utf-8', { fatal: true })` по змінених файлах.

- **Edit/Write перетворюють `\uXXXX` у тексті правки на сам символ** · 2026-12-08 · confirmed
  Регекс невидимих символів, написаний через Edit як `[​-‏…]`, у файлі опинився з реальними zero-width/bidi
  символами (видно лише в `cat -A`); `old_string` з `﻿` не відрізняється від літерального BOM («no changes to make»).
  Escape-текст для невидимих символів записувати скриптом, що будує `\` через `String.fromCharCode(92)`, і перевіряти
  `grep`-ом рядок після запису. Доказ: `HIDDEN_CHARACTERS` у `server/src/modules/skills/domain.ts` (M3).
  Сам приклад у дужках вище зіпсувався так само: там стоять реальні символи U+200B, U+200F, U+2026, а не escape-текст.
  Виправлення: невидимі там U+200B і U+200F (у регексі) та U+FEFF (у згадці `old_string`); «…» — звичайна U+2026.

- **Новий агент із `.claude/agents/` недоступний у сесії, в якій його створено** · 2026-12-10 · confirmed
  Виклик `Agent(subagent_type: "researcher")` одразу після створення файлу → `Agent type 'researcher' not found`:
  перелік агентів читається на старті сесії. Що робити: перезапустити сесію. Обхід без перезапуску — `general-purpose`
  з дорученням прочитати файл агента й діяти за ним, але тоді `tools`/`disallowedTools` і `hooks` з frontmatter не
  діють (обмеження тримаються лише на тексті). Доказ: помилка виклику в сесії 2026-12-10 (гілка `Module-L03`).

## Recurring Errors & Fixes

- **`db:migrate` / `db:seed` мовчки нічого не роблять на Windows** · 2026-11-22 · confirmed
  `./scripts/dev.sh` пише успіх, але в БД немає таблиць, API віддає 500 (`Failed query … from "users"`).
  Причина: CLI-блок у `server/src/db/{migrate,seed}.ts` запускається за умови
  ``import.meta.url === `file://${process.argv[1]}` ``; на Windows це `file:///D:/…` проти `file://D:\…` — не збігається.
  Правильний фікс: порівнювати через `pathToFileURL(process.argv[1]).href`.
  Обхід: разовий скрипт у `server/`, що (відносними імпортами) викликає `runMigrations`, `createDb` і `seed`; запуск
  `pnpm exec tsx <файл>`. Доказ: `server/src/db/migrate.ts`.
  Update 2026-11-22: підтверджено ще раз (міграція `0010` для `agent_runs.cost_usd`). `pnpm db:generate` на Windows працює
  нормально; застосування — лише через разовий скрипт з відносними імпортами, перевірка `\d agent_runs` у контейнері й
  `select count(*) from drizzle.__drizzle_migrations` (було 11 рядків після `0010`).
  Update 2026-12-07: виправлено в коді — `server/src/db/cli-entry.ts` (`isCliEntry` через `pathToFileURL`), обхід більше не
  потрібен. Перевірено на чистому Postgres: `pnpm db:migrate` + `pnpm db:seed` на Windows дали 40 таблиць і 11 міграцій.
  `dev.sh` після міграцій перевіряє `to_regclass('public.agent_runs')`. Залишок: запуск через symlink/junction-шлях
  може знову не збігтися (Node розгортає realpath лише для `import.meta.url`).

## Session Notes

### 2026-11-22
Запустили dev-digest локально (Docker Postgres + API :3001 + web :3000), провели онбординг по проєкту, створили структуру
`CLAUDE.md` + `INSIGHTS.md` + `docs/` + `specs/` у корені й чотирьох модулях та skill `engineering-insights`.
Шлях пройшов через два глухі кути: pnpm 12 і тихий `db:migrate` на Windows (обидва — вище). Не перевірено: чи нова сесія
справді підтягує `CLAUDE.md` і викликає skill.

## Open Questions

- **Уніфікувати `vendor/shared` між client і server?** · 2026-11-22 · open
  Копії вже розійшлися. Варіанти: спільний пакет або скрипт синхронізації. Наступний крок: порівняти контракти по одному й
  визначити, яка сторона новіша.
- **Виправити Windows-баг у `migrate.ts`/`seed.ts` у коді?** · 2026-11-22 · open
  Зараз лише обхід. Потрібне рішення користувача: чи правити вихідники (мінімальна зміна — `pathToFileURL`).
- **Security Reviewer: `approve` зі score 0** · 2026-11-23 · open
  На `pomrok#3` Security Reviewer повернув verdict `approve`, score `0`, 0 знахідок (General/Performance — 95). Може бути
  артефакт моделі (`deepseek-v4-flash`) або відсутня валідація узгодженості verdict/score у `reviewer-core`. Наступний
  крок: повторити прогін і подивитися `raw_output` у trace; перевірити reduce-логіку в `reviewer-core/src`.
  Update 2026-12-07: reduce-логіку перевірено — це НЕ пояснення. `scoreFromFindings([])` дає 100, тож «0 знахідок і score 0»
  поточний код видати не може (хіба запис зроблено до детермінованого score). Додано `reconcileVerdict` (verdict узгоджується
  зі знахідками після grounding), але саме цей випадок лишається відкритим: дивитися `raw_output` того запуску.
