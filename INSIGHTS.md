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
  Update 2026-12-22: Windows може зарезервувати :5433 (`bind … forbidden by its access permissions`), тоді `E2E_PG_PORT=5533`.
  `agent-browser` не обов'язково ставити глобально: `npm i agent-browser` у тимчасовій теці, `AGENT_BROWSER_BIN` на `.exe` і
  `AGENT_BROWSER_EXECUTABLE_PATH` на системний Chrome. Flows 04 і 05 тут падали через гонку: клік по рядку PR до
  завантаження списку. Копія з доданим `wait --text` перед кліком дала 7/7; у репозиторії flows не змінено.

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
  Update 2026-12-10: в основній сесії вже не відтворюється. Сесія стартувала в батьківській теці; після роботи з файлами
  в `dev-digest/` проєктні скіли з'явилися в переліку доступних («from dev-digest/.claude/skills»), і
  `Skill("engineering-insights")` завантажив скіл. Для субагентів не перевірено: усі сім агентів і далі читають скіли
  файлами (`Skill` у `disallowedTools`).

- **Denylist імен команд у hook-guard пропускає скрипт за шляхом** · 2026-12-10 · confirmed
  `planner-write-guard.mjs` порівнював лише ім'я команди зі списком заборонених, тож `./scripts/e2e.sh` (і будь-який
  виконуваний файл за шляхом чи з невідомим іменем) проходив із кодом 0, хоча planner має лише дивитися. Що робити: у
  guard'ах — allowlist дозволених команд, решта блокується. Виправлено того ж дня; так само зроблено `agent-guard.mjs`.
  Доказ: `printf '%s' '{"tool_name":"Bash","tool_input":{"command":"./scripts/e2e.sh"}}' | node
  .claude/hooks/planner-write-guard.mjs` давав `exit=0`, тепер `exit=2`; `planner-write-guard.test.mjs` (188 кейсів).

- **Перейменувати лише файл агента: його hook-guard мовчки вимикається** · 2026-12-13 · confirmed
  Guard'и порівнюють `agent_type` зі своїм іменем агента і чужих пропускають (`exit 0`), тож після `planner` →
  `implementation-planner` старий guard пустив би запис куди завгодно, без жодної помилки. Що робити: разом із `name` у
  frontmatter міняти `AGENT` у `planner-write-guard.mjs` (або ключ `POLICIES` в `agent-guard.mjs` і аргумент hook'а).
  Доказ: той самий Write у `specs/x/spec.md` дає `exit=0` для чужого `agent_type` і `exit=2` для правильного; тест «the
  agent file exists under the name the guard checks» у `planner-write-guard.test.mjs` тепер ловить розбіжність.
  Update 2026-12-15: та сама перевірка тепер є і для агентів на `agent-guard.mjs`: тест «name, file name and policy agree» в
  `agent-guard.test.mjs` сам знаходить кожного, чий frontmatter називає цей guard (додано разом із `pr-reviewer`).

- **Implementer звітує «Skills applied», не відкривши жодного `SKILL.md`** · 2026-12-13 · confirmed
  У 6 із 6 запусків (2026-12-10/11) правило «read SKILL.md before writing the code» не виконано, а звіти перелічують 3-6
  skills; натомість `architecture-reviewer` скіли справді читає. Імовірна причина: план уже містить витяг правил, а
  повний набір для client — 81 КБ. Що робити: колонці «Skills applied» не вірити; обов'язкові правила писати в план.
  Доказ: виклики Read/Grep/Bash у `~/.claude/projects/<проєкт>/*/subagents/agent-*.jsonl` (шукати `SKILL.md`).
  Update 2026-12-13 (пізніше): текст агентів змінено: планер пише до 10 правил у план і позначає 1-2 skills «Open», у звіті
  implementer'а — лише відкриті файли. Чи він їх справді відкриває, ще не перевірено: дивитись транскрипт першого запуску.
  Update 2026-12-13 (workflow-retro): підтверджено скриптом на сесії `0913875d`: 3 із 3 implementer'ів назвали у звіті 3-6
  skills, відкрили 0. Звіт субагента шукати у виклику `SubagentHandback` (`input.message`), а не в останньому тексті; рядки з
  однаковим `message.id` — одна відповідь API, інакше токени завищені в рази.
  Update 2026-12-14: перший запуск за новим текстом (Project Context, сесія `111c63c1`): звіти вже чесні, але позначку «Open»
  виконав 1 із 2 implementer'ів: серверна лінія відкрила `onion-architecture`, клієнтська `frontend-ui-architecture` — ні. Обидва
  рев'ювери знахідок через це не мали: вистачило правил, виписаних у план.
  Update 2026-12-14 (Onboarding, сесія `12b6b9ee`): «Open» виконала знову 1 із 2 позначених ліній (сервер, хвиля 3). Новий різновид:
  перший прохід `architecture-reviewer` зайняв 36 с, більшість файлів не відкрито, а вердикт «NO BLOCKING ISSUES». Що робити:
  просити перелік прочитаних файлів і повертати на другий прохід (він дав 3 знахідки).
  Update 2026-12-15 (PR Brief): з вимогою перелічити прочитані файли перший прохід сам чесно написав «42 із 60+» і назвав
  непрочитані; другого проходу для архітектури не знадобилось, а дефекти знайшов браузер, не рев'ювер.
  Update 2026-12-22 (Multi-Agent Review, сесія `6446f3ee`): уперше всі 6 implementer'ів відкрили `SKILL.md` свого пакета
  (`onion-architecture` чи `frontend-ui-architecture`), і звіти це називають правдиво. Рев'юер архітектури дав 0 major, 2 minor.

- **Економити токени implementer'а на тестах: не там вузьке місце** · 2026-12-13 · confirmed
  За 6 запусків вивід перевірок — 6% обсягу інструментів (оцінка ~4% з урахуванням повторного читання контексту), план —
  ~33%, код — ~30%, власні правки — ~22%. Тести коштують часу (~25%), а не токенів. Що робити: коротші плани або зріз
  задач на лінію, менше задач на один запуск (11 задач одним агентом: 52 ходи, контекст 236k). Основна сесія стартує зі
  ~100-117k контексту проти ~14k у субагента. Доказ: `message.usage` у тих самих транскриптах.
  Update 2026-12-13 (пізніше): внесено ліміти (план 30 КБ, прохід 5 задач), повний набір перевірок іде один раз через
  `scripts/run-checks.mjs` (5 пакетів ~2,5 хв, повтор на тому самому дереві — з кешу). Економію на реальній фічі не заміряно.
  Update 2026-12-14: перший план за цими лімітами (Project Context, 55 AC, 11 задач) у 30 КБ не вмістився: 32,8 КБ після
  стискання з 40,7. Для такої фічі або свідомо приймати перевищення, або ділити план. Доказ: `specs/2026-12-13-project-context/plan.md`.
  Update 2026-12-14 (реалізація того самого плану): три проходи implementer'а — 83k, 206k і 229k токенів субагента, одне коло
  виправлень — 62k. Повний `run-checks --it` лише двічі: після хвиль і після виправлень (інтеграційні тести ~3 хв).
  Update 2026-12-14 (Onboarding, 50 AC, 13 задач): план — 44,6 КБ, ~5 КБ із них додало cross-model рев'ю, ~6,5 КБ — таблиця
  «AC → задача → тест» і 24 припущення. 30 КБ для фічі на ~50 AC нереальні; власник прийняв один файл без поділу.
  Update 2026-12-14 (Onboarding, реалізація): implementer'и 103k, 234k, 232k, 159k, виправлення 64k і 109k; `test-writer` 173k і 156k;
  `plan-verifier` 149k. `test-writer` лише зі специфікації дав 41 тест, 3 з них червоні — справжні дефекти; ще 4 дефекти
  екрана знайшов тільки огляд у браузері (діаграма, вічне завантаження, мітка змісту, розмір посилань).
  Update 2026-12-15 (PR Brief, 57 AC): так само — `run-checks --it` зелений (954 + 640 + 204 тести), `/code-review low` без знахідок,
  а огляд у браузері дав 4 дефекти: Back лишав сфокусовану кнопку поза екраном (AC-54), текст генерації і тост дублювались,
  підсвітка рядка при reduced motion не з'являлась. Два кола виправлень (implementer 35k і 32k токенів), `plan-verifier` 191k + 206k.
  Update 2026-12-22: цифри вище — лише нові токени субагентів, без читання кешу й головної сесії, тож для оцінки ціни не
  годяться. Уся фіча SPEC-04 за транскриптами й тарифами API ≈ $259: `/pr-self-review` $121 (342 агенти, 6 серій), головна сесія
  реалізації $95 (медіана контексту 264k), спека й план $25, implementer'и з виправленнями $15, обидва рев'юери $2,4. Що робити:
  економити на кількості саморев'ю й довжині головної сесії (реалізація в новому чаті), а не на implementer'ах. Рахувати
  `message.usage` раз на `message.id`: рядки транскрипту його повторюють.
  Update 2026-12-22 (Multi-Agent Review, 17 задач, 4 implementer'и): за тією ж методикою ≈ $51 замість $259. План замінив
  серії саморев'ю одним колом виправлень і одним проходом двох рев'юерів, а реалізація йшла в новому чаті. Спека й план
  дорожчі за весь код ($31 проти $7). Цифри: `specs/2026-12-22-multi-agent-review/run-analysis.md`.
  Update 2026-12-23 (перерахунок, замінює обидві суми вище): SPEC-04 — $262,37, Multi-Agent Review — $55,09. Бракувало стискань
  контексту: їхній `usage` не в транскрипті, а в `<сесія>/subagents/model-calls/calls.jsonl.record` ($3,47 і $2,62). Саморев'ю в
  SPEC-04 було 9, а не 6 (342 агенти, 34-39 на серію), тож одна серія коштує $12,5-14,1, а не ~$20. Висновки ті самі.
  Update 2026-12-23 (Export to CI, сесія `8cec8926`): цифри вище — без читання кешу й головної сесії, для ціни не годяться. Повна
  вартість за тарифами API ≈ $36 (51,8 млн токенів): рев'ю $11,1, головна сесія $10,1, спека й план $8,8, implementer'и з
  виправленнями $5,6. Найдорожчі рев'ю — два на Opus (безпека $5,5, `/code-review low` $3,4); `plan-verifier` і
  `architecture-reviewer` на Sonnet — по ~$1. Рахувати `message.usage` раз на `message.id`.
  Update 2026-12-23 (обидві фічі L07 до мержу, усі сесії): $156, з них $64,5 — уже після готового коду. Суми вище цього не
  містять: лише сесія саморев'ю й виправлень Multi-Agent Review коштувала ще ~$40. Тож ціну фічі рахувати разом із
  сесіями після `/implement`. Цифри: `docs/retro/ledger.md`, R3.

- **`/pr-self-review` гарантовано дає `BLOCKED`, якщо змінено `client/src/vendor/ui/nav.ts`** · 2026-12-15 · confirmed
  `route.mjs` вважає будь-яку зміну вендореного файла critical з `verified: true`, тож рев'юери нічого не змінять. Але новий пункт меню
  інакше не додати: вендорений `Sidebar.tsx` сам імпортує `NAV`. Плани SPEC-01 і SPEC-02 дозволяли по одному рядку, gate про це не знає.
  Що робити: перед запуском рев'юерів дивитися `doNotTouchViolations` у виводі `route.mjs`; виняток вирішує власник. І ще: спершу коміт
  (і злиття `main`), потім рев'ю, бо `diffHash` рахує untracked-файли окремо і після коміту вердикт стає застарілим.
  Доказ: `route.mjs` (`protectedFindings`), `lib.mjs` (`computeDiffHash`), `shell/Sidebar.tsx:3`.
  Update 2026-12-15 (пізніше): власник дозволив виняток: у `routing.json` окремий запис `sidebar-menu` лише для `nav.ts`, вище за
  `vendored` (діє перший збіг), тож файл читають рев'юери. Зміна `Sidebar.tsx` і далі блокує (перевірено).
  Update 2026-12-23: виняток спрацював на гілці multi-agent: `nav.ts` змінено, `doNotTouchViolations: []`.

- **Після squash-мержу попередньої фічі `/pr-self-review` без `--base` рев'юїть її ще раз** · 2026-12-23 · confirmed
  Гілка виросла з гілки SPEC-04, а в `main` SPEC-04 потрапив одним squash-комітом. Тож merge-base з `origin/main` старий (`91de051`), і diff
  охоплює ще й усю стару фічу: зайві рев'юери й токени. Що робити: знайти в гілці коміт, чиє дерево збігається з `origin/main`
  (`git diff <коміт> origin/main` порожній), і передати його: `--base <коміт>`. Доказ: `698b197` проти `102778f`, 186 файлів замість усієї SPEC-04.
  Update 2026-12-23: те саме для спільної гілки, куди злито вже перевірені фічі: `--base <мерж-коміт>` лишає тільки те, що додано після мержу.
  Обмеження: розв'язання конфліктів у самому мержі так ніхто не рев'юїть. Доказ: `Module-L07`, 2 пакети з `e6cb88d` проти 51 з `origin/main`.

- **Перевірка чутливості евалів (SPEC-04 NFR-9) на deepseek: «гарний» промпт знизив recall, а «поганий» ледь дотягнув до −20 пт** · 2026-12-20 · confirmed
  Test Quality Reviewer, 8 кейсів, 3 trials. Промпт v3 «звітуй про непротестовану гілку на рядку коду, а не тесту» дав recall 67 → 50 %:
  must_find, поставлені на `*.test.ts`, провалились, бо модель перенесла туди ж і env-залежність (`rewards.ts:5` замість тесту). Збіг —
  лише той самий файл, тож промпт, що каже, *куди* ставити знахідку, ламає кейси, розмічені за іншою політикою. «Report only style
  issues» `deepseek-v4-flash` виконує частково (лишає знахідки категорії `test`), і recall упав рівно на 20,0 пт — на межі критерію.
  Що робити: для «поганого» промпту прямо забороняти категорію, яку перевіряють must_find, і закладати запас понад 20 пт. Відновити
  стару версію через Promote не можна: кнопка просуває лише версію *новішого* з двох прогонів, тож старшу повертають через Config.
  Доказ: прогони `10336d38…`, `67034a8d…`, `245d989f…`; `specs/2026-12-19-eval-pipeline/demo-script.md`.

## Codebase Patterns

- **`vendor/shared` — це дві фізичні копії, а не один пакет** · 2026-11-22 · confirmed
  `client/src/vendor/shared` і `server/src/vendor/shared` розійшлися: `diff -rq` показує відмінності в `adapters.ts` та
  `contracts/{eval-ci,knowledge,productionize,trace}.ts`. Зміну контракту робити в обох копіях і перевіряти сумісність.
  Update 2026-11-22: спосіб, що спрацював для `cost_usd` (`trace`, `review-api`, `platform`): один скрипт із однаковими
  заміною й перевіркою «рівно один збіг» для `server/…` і `client/…`, потім порівняння `git diff` обох копій (були ідентичні).
  Update 2026-12-11 (Blast Radius): той самий прийом для `BlastRadiusResponse` у `contracts/review-api.ts` — `diff` копій
  порожній, `check-shared-sync` in sync. Правило «vendor/shared do-not-touch» не забороняє зміну в обох копіях; планер
  спершу тримав DTO в модулі сервера, а клієнт копіював тип руками — architecture-reviewer це зловив (F1).
  Update 2026-12-19 (SPEC-04): новий `contracts/eval.ts` побайтово однаковий в обох копіях, старі eval-типи прибрано з
  `eval-ci.ts`/`knowledge.ts` в обох; `check-shared-sync --update-baseline` змінив лише хеші цих двох файлів (4 known-diverged).
  Нове: клієнт уперше імпортує з shared значення (`EVAL_LIMITS`, Zod-схему), і webpack не розв'язував `./x.js` → `.ts`
  (див. `client/INSIGHTS.md`, «Перший value-імпорт з `@devdigest/shared`»).
- **Чотири незалежні пакети без workspace** · 2026-11-22 · confirmed
  Кожен має свій lockfile; `server`/`client` — pnpm, `reviewer-core`/`e2e` — **npm**. Спільний код — через tsconfig path
  alias (`@devdigest/reviewer-core` → `../reviewer-core/src`), а не опубліковані модулі.

- **Seeded demo-PR `acme/payments-api#482` має порожній diff** · 2026-11-23 · confirmed
  `repos.clone_path = null` і фейковий `head_sha` → trace: «Diff ready — 0 changed file(s)». Усі три агенти відповідають
  `approve`/100 «diff is empty» і не бачать hardcoded Stripe-ключ зі сід-рев'ю (CRITICAL 0.98 `src/config.ts:12`), тож цей PR
  не міряє якість агентів. Для порівняння до/після використовуй реальний PR (`Donetello/pomrok`, є клон і diff).
  Доказ: `GET /runs/:id/trace`, `GET /pulls/:id/reviews`.
  Update 2026-12-11: уточнено для `Donetello/pomrok#3`: у клоні немає гілки `codex/pomrok-web`, `git diff` падає, і
  сервер бере збережені патчі PR («Using the persisted PR file patches…») — diff непорожній (9 файлів), рев'ю валідне.
  Ще: у trace `verdict=approve, score=0`, а API/MCP віддає `score: 100` (прогін `fb966538…`) — різна семантика, не баг?

- **Новий пакет у корені невидимий для субагентів, поки його не внесено в allowlist'и hooks** · 2026-12-11 · confirmed
  `RUN_FOLDERS` у `.claude/hooks/agent-guard.mjs` (~287) дозволяє `tests` лише в `client`/`server`/`reviewer-core`, `lint`
  ще й в `e2e`; `routing.json` (`typescript-expert`) охоплює лише ці чотири. Тож для `mcp/` (M4) plan-verifier і test-writer не
  запустять тести, а рев'ю типів не спрацює. Що робити: разом із новим пакетом додати його в обидва списки (+ кейси в
  `agent-guard.test.mjs`, шлях у `test-writer.allow`). Доказ: Open questions у `specs/mcp-server/plan.md`.
  Update 2026-12-11: для `mcp/` розв'язано (Task 1 плану): `mcp` у `RUN_FOLDERS` (tests, lint), у `test-writer` allow/createOnly
  і в `routing.json`; `node --test .claude/hooks/agent-guard.test.mjs` — 282 pass, 0 fail. Рецепт лишається для наступного пакета.
  Update 2026-12-17: той самий стан для `evals/` (L06): його немає в `RUN_FOLDERS`, `routing.json` і ще в `PACKAGES` у
  `scripts/run-checks.mjs` (четвертий список, у рецепті його бракувало). Пакет імпортовано, списки поки не змінено.
  Update 2026-12-22: рецепт із чотирьох списків спрацював для `agent-runner/`. П'яте місце — споживач `reviewer-core` із власним alias.

- **Повні набори тестів усіх пакетів одночасно вичерпують пам'ять (16 ГБ, WSL і Docker запущені)** · 2026-12-22 · confirmed
  Прогін вбито, вільних лишилося 0,5 ГБ. Що робити: `REQUIRE_DOCKER=1 VITEST_MAX_FORKS=3 VITEST_MAX_THREADS=3 node scripts/run-checks.mjs
  --pkg <усі> --it` одним процесом: він іде по черзі, ~7 хв, 239 інтеграційних без skipped. Під час прогону не міняти файлів, навіть
  зайвих: інакше `INCOMPLETE - files changed`. Паралельно можна лише рев'ю без тестів.
  Update 2026-12-23: `run-checks.mjs` тепер сам тримає ці межі: 3 воркери Vitest, якщо `VITEST_MAX_*` не задано, і lock, через який
  другий одночасний запуск у тому ж worktree одразу дає `INCOMPLETE`. Прямі виклики `vitest` і інші worktree він не стримує.

- **«Готова інфраструктура» із завдання L07 частково відсутня в коді** · 2026-12-22 · confirmed (читанням коду)
  Немає евристики групування знахідок і модуля `server/src/modules/ci/` (ні тут, ні в `upstream/lesson-7-lab/multiagents-start`);
  `executeRuns` запускає агентів послідовно; `POST /pulls/:id/review` бере лише `agentId` або `all`; `agent_runs` не має посилання
  на `multi_agent_runs`; `devdigest-result.json` (`CiResultArtifact`) містить лічильники й назву агента, а не знахідки. Що робити:
  перед спекою звіряти кожне «готове» з кодом. Рішення для worktree A — у `specs/2026-12-22-multi-agent-review/spec.md`.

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
  Update 2026-12-13: буває хибне спрацювання — guard дивиться на весь текст команди, тож heredoc, де назва цього файлу
  і `sed -i` чи `rm` стоять просто як дані (тест-кейси іншого hook'а), блокується, хоча файл не зачеплено.
  Update 2026-12-13: ще раз — heredoc-скрипт масових замін у `.claude/agents/*.md`, де ця назва була в тексті, а `rm`
  прибирав тимчасовий файл. Що робити: такі правки вносити Edit'ом у самі файли, а не скриптом у Bash.

- **Макет `DevDigest Design (standalone).html` не відкрити в браузері панелі** · 2026-11-23 · confirmed
  `file://` до нього недоступний, а підняти для нього `http-server` заблокував класифікатор дозволів. Обхід: прочитати
  файл як текст — перелік артбордів дає `Grep -o` по `DCArtboard id=\"…\" label=\"…\"` (рядок ~178), назви екранів
  відповідають компонентам (`dashboard` → список PR, `pr-runs` → таймлайн, `trace-hist` → панель запуску). Вміст
  компонентів у base64, тож деталі вигляду потрібні зі скріншотів від користувача. Доказ: `specs/cost/spec.md`.
  Update 2026-11-23: спростовано в частині «потрібні скріншоти». Бандл містить `<script type="__bundler/manifest">`
  (JSON: uuid → `{mime, compressed, data}`); `data` = base64 + gzip. Розпакувавши через `zlib.gunzipSync`, отримуємо
  вихідники екранів (`screen_dashboard.jsx`, `prdetail_runs.jsx`, `screen_trace.jsx`, `primitives.jsx`) — точні колонки,
  формати й порядок елементів читаються текстом, без браузера. Роби це в тимчасовій папці, нічого не запускаючи.
  Update 2026-12-13: тепер це робить `node scripts/unpack-design.mjs "<файл>.html" <порожня тека>` — 28 вихідників,
  `template.html` (композиція артбордів) і `index.md` з 44 екранами; вхід для агента `spec-creator`.
  Update 2026-12-13 (пізніше): у батьківській теці вже дві версії бандла. `… (standalone) (5).html` (30 вихідників, 47
  екранів) додає `context_docs.jsx` і `data_context.jsx` (Project Context), у файлі без номера їх немає. Розпаковувати
  обидві й порівнювати `diff -rq`: видно, що змінилося в дизайні.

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
  Update 2026-12-10: підтверджено й для багаторядкових вставок: Edit із LF-`old_string`/`new_string` у 9 CRLF-файлах
  (`reviewer-core/src`, `server/src`, `.env.example`, README) лишив їх суцільно CRLF — `grep -vc $'\r$'` = 0 у кожному.
  Update 2026-12-10: причина — autocrlf, а не самі файли: `git ls-files --eol client/messages/en/shell.json` → `i/lf
  w/crlf attr/text=auto`. У репозиторії LF, у робочому дереві CRLF; так само й `messages/*.json` (а не LF, як пише
  client/INSIGHTS). Новий файл від Write (LF) git при коміті нормалізує — конвертувати руками не треба.

- **Перевірка проміжних комітів у `git worktree` з `node_modules`-junction: typecheck працює, lint і TS2742 — ні** · 2026-12-10 · confirmed
  Щоб перевірити кожен коміт серії, не чіпаючи робоче дерево: `git worktree add --detach <tmp>` і junction'и
  `<tmp>/<pkg>/node_modules` → справжні. `cmd //c mklink /J` з Git Bash падає («Invalid switch» — MSYS псує `/J`),
  працює PowerShell `New-Item -ItemType Junction`. Через junction модулі резолвляться поза проєктом, тож маємо хибні помилки:
  клієнтський `tsc` дає 2× TS2742 у `skills/*/styles.ts` (так само на базовому коміті), а ESLint `import-x/no-restricted-paths`
  вважає забороненими навіть `react`/`drizzle-orm` (194 і 80 помилок). Typecheck сервера/ядра й тести достовірні; lint
  перевіряти лише в основному дереві. Прибирання: спершу зняти junction (`[IO.Directory]::Delete(link, $false)`), потім
  `git worktree remove --force` — інакше видалення може піти в справжні `node_modules`. Доказ: розбиття intent layer на коміти.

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
  Update 2026-12-10: друга причина тієї самої помилки — сесію відкрито в батьківській теці (`AIAgenticCourse`), а не в
  `dev-digest`: тоді недоступні й давно закомічені агенти (`Agent type 'researcher' not found`), і перехід робочої
  теки в `dev-digest` посеред сесії цього не лікує. Офіційна документація (code.claude.com/docs/en/sub-agents.md)
  каже, що новий файл агента підхоплюється за секунди без перезапуску, — тут це не підтвердилося й окремо не
  перевірялося. Обхід через `general-purpose` справді не тримає меж: «planner» тричі скористався `Edit`, якого
  справжній planner не має. Відкривати сесію в `dev-digest`; після обходу звіряти `git status`.
  Update 2026-12-13: твердження документації тепер перевірено і тут спростовано — сесія відкрита в `dev-digest`, давно
  закомічені агенти доступні, а щойно створений `spec-creator` — ні (`Agent type 'spec-creator' not found`) і через
  кілька хвилин. Окремим процесом теж не перевірити: CLI `claude` на цій машині немає в PATH. Лише нова сесія.
  Update 2026-12-13 (виправлення попереднього рядка): нова сесія не потрібна. У межах того самого ходу агент недоступний,
  а на наступному ході (нове повідомлення користувача чи субагента) `spec-creator` з'явився в переліку й запустився.
  Що робити: створити файл, завершити хід, тоді викликати. Для сесії, відкритої в батьківській теці, не перевірено.
  Update 2026-12-13: зі змінами наявного агента так само. `spec-creator`, запущений у тому ж ході, що й правка його файлу,
  мовчки стартував зі старим текстом і старими `tools` (без `Agent`); на наступному ході — вже з новими. Прогін у ході
  правки нічого не доводить: проси агента назвати свої інструменти.

- **Субагент може сам запускати субагентів, але обмежити їхній тип через frontmatter не можна** · 2026-12-13 · confirmed
  `general-purpose` запустив два `researcher` паралельно й отримав обидва звіти в тому самому ході. Документація: вкладення
  за замовчуванням до трьох рівнів (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`), а список типів у `Agent(researcher)` діє лише
  для головного потоку (`claude --agent`), у субагента його ігнорують. Що робити: у `tools` писати просто `Agent`, а межу
  «лише researcher» тримати текстом агента або hook'ом. Доказ: проба в сесії 2026-12-13; code.claude.com/docs/en/sub-agents.md.

- **Guard, що звіряє шляхи регексами, на Windows обходиться написанням шляху** · 2026-12-10 · confirmed
  `client/src/Vendor/…` (інший регістр), `docs/skills./x.md` (крапка чи пробіл у кінці сегмента), 8.3-ім'я
  (`AGENT-~1`) і NTFS-потік (`a.tsx:b.test.tsx`) — це ті самі файли, але чутливе до регістру deny-правило їх не
  впізнає. `git ls-files --error-unmatch server/test/helpers/PG.ts` теж дає 1 при `core.ignorecase=true`, тож перевірка
  «файл відстежується» хибно каже «ні». Що робити: deny-правила нечутливі до регістру, такі написання відсікати, для
  git — pathspec `:(icase,literal)<шлях>`. Доказ: `.claude/hooks/agent-guard.mjs`, кейси в `agent-guard.test.mjs`.

- **Переглянути демо-відео (mp4) без плеєра: кадри ffmpeg у контакт-листи; `drawtext` тут не працює** · 2026-12-10 · confirmed
  ffmpeg/ffprobe стоять через winget. `-vf "fps=1/10,scale=640:-1"` → кадр кожні 10 с, потім `-framerate 1 -i f_%03d.png
  -vf tile=3x3` → аркуші 1920 px, які читаються як зображення; деталі — окремий кадр `-ss <t>` з `crop`. Підпис часу
  через `drawtext` падає з «Fontconfig error: Cannot load default config file» (нема fontconfig) — час рахувати з
  номера кадру. Звук так не перевірити: розпізнавання мови на машині немає. Доказ: звірка прикладу демо hw-3.

- **`gh pr create` падає з помилкою, а PR усе одно створено** · 2026-12-10 · confirmed
  На PR із 137 файлами `gh pr create` двічі дав `GraphQL: Something went wrong…`, а REST `POST /pulls` повернув 502.
  За хвилину `gh pr list --head <гілка> --state all` показав відкритий PR #3. Тіло й файли в нього були правильні. Що
  робити: після такої помилки не повторювати створення одразу. Спершу перевірити `gh pr list --head`, інакше можна
  отримати дубль. Доказ: Donetello/dev-digest#3.
  Update 2026-12-19: інша помилка з тим самим правилом: `gh pr create` без `-R` у цьому checkout дав `No commits between
  main and feat/evals-ci, Head ref must be a branch`, бо `gh repo set-default` не задано, а є remote `upstream`
  (ai-agentic-engineering-neo/dev-digest), і gh цілився туди. Перевірка `gh pr list -R Donetello/dev-digest --head`
  дублів не показала, і `gh pr create -R Donetello/dev-digest …` спрацював. Що робити: у цьому репо завжди передавати
  `-R Donetello/dev-digest` у `gh pr`. Доказ: Donetello/dev-digest#6.
  Update 2026-12-23: читання теж мовчки йде не туди: `gh pr list` без `-R` показав 20 чужих PR з `upstream` і жодного свого.
  Update 2026-12-20: третій вигляд того самого: `gh pr create -R …` надрукував лише підказки про `gh event listen`, без
  URL і без помилки, а PR було створено. Правило те саме: URL брати з `gh pr list -R … --head`. Доказ:
  Donetello/dev-digest#7.

- **Гейт `pr-review-gate.mjs` блокує `gh pr create` і в чужому репозиторії** · 2026-12-10 · confirmed
  Хук дивиться на `verdict.json` цього checkout'а, а не на репозиторій, куди йде PR. Тому тестовий PR у
  Donetello/pomrok (окремий клон у scratchpad) теж заблоковано, щойно INSIGHTS.md змінився після рев'ю. Що робити:
  перед відкриттям PR в іншому репо мати свіжий PASS тут, або попросити користувача пройти `/pr-self-review`. Доказ:
  блок «вердикт застарів» перед Donetello/pomrok#14.
  Update 2026-12-19: гейт реагує на текст, а не на команду. `git commit -F - <<EOF`, у повідомленні якого згадано
  «gh pr create», заблоковано як відкриття PR (регулярка шукає фразу в усьому рядку команди). Що робити: не писати цю
  фразу в повідомленнях комітів і heredoc'ах; гейт тут ні до чого обходити. Доказ: коміт `44aac38` (перша спроба).

- **Новий PR з гілки, чий попередній PR злито squash'ем: спершу злити `main` у гілку** · 2026-12-20 · confirmed
  `feat/evals-ci` уже мала злитий squash'ем PR #6 (`91de051` у main), але гілка лишалась на старій базі. Тому diff
  проти main показував 299 файлів замість ~183, а `evals/proxy/docker-compose.yml` давав add/add-конфлікт. Що робити:
  перед новим PR робити `git merge origin/main` (не rebase: історія вже запушена), а потім заново проганяти
  `/pr-self-review`, бо вердикт прив'язаний до diff. Дерево після злиття тут лишилось байт-у-байт тим самим. Доказ:
  merge-коміт `698b197`, Donetello/dev-digest#7.
  Update 2026-12-23: те саме б'є і по мержу гілок-нащадків у нову гілку від `main`: прямий мерж `feat/multi-agent-review` давав 8
  несправжніх конфліктів. Допоміг попередній `git merge 698b197` (дерево як у `main`, змін нуль): він стає спільним предком, і перша
  гілка зливається чисто. Перевірити без змін у дереві: `git merge-tree --write-tree --merge-base=<коміт> HEAD <гілка>`.

- **Кадри для демо-відео — headless Chrome через CDP, а не скріншоти вбудованої панелі** · 2026-12-10 · confirmed
  Скріншот панелі браузера віддає 800×500 навіть з емуляцією 1440×900 — для відео замало. Працює
  `chrome.exe --headless=new --remote-debugging-port=9333 --user-data-dir=<scratch>` плюс маленький Node-скрипт на
  вбудованому `WebSocket`: `Emulation.setDeviceMetricsOverride` 1440×900, `Runtime.evaluate` для кліків за текстом,
  `Page.captureScreenshot`. `agent-browser` з e2e глобально не встановлено. Відео: ffmpeg concat-демуксер (`file`/
  `duration` на кадр) + склеєні кліпи озвучки; останній кадр concat подовжує відео, тож обрізати `-t <довжина аудіо>`.
  Доказ: `specs/smart-diff/smart-diff-demo.mp4`.
  Update 2026-12-11: підтверджено на демо Blast Radius (`deviceScaleFactor: 2` → 2880×1800, наближення — `crop` у ffmpeg).
  Пастка: сторінка PR гортається у внутрішньому контейнері, не у `window` (`window.scrollBy` нічого не робить), а ~230 px
  зверху — липка шапка з вкладками: прокручувати найближчого предка з `overflow-y: auto` на `top − 260`. Доказ:
  `specs/blast-radius/demo-script.md` (нотатки до запису).
  Update 2026-12-15: підтверджено на демо Module L05. Наближення простіше робити одразу в Chrome: `Page.captureScreenshot` з `clip` і
  `clip.scale` — текст лишається чітким без `crop`. Пастка: `clip` рахується від документа, тож на прокрученій сторінці (GitHub) без
  `cssVisualViewport.pageX/pageY` кадр порожній. Плавні наближення тексту роздувають файл (4 хв: 71 МБ при crf 20); двопрохідний
  x264 на 400 кбіт/с дав 15,6 МБ без видимої втрати. Доказ: `specs/2026-12-15-module-l05-demo/module-l05-demo.mp4`.
  Update 2026-12-20: підтверджено на демо Eval Pipeline (лише статичні кадри: 2:51, crf 26 `-tune stillimage` → 4,6 МБ без двох проходів).
  Пастки: «Turn into eval case» у знахідки без рішення має `aria-disabled` і клік ігнорує, тож потрібна прийнята чи відхилена знахідка;
  картку розгортає шеврон, а це SVG без `.click()`, тому `dispatchEvent(new MouseEvent('click',{bubbles:true}))`. Toast у перші ~1,5 с
  напівпрозорий. Кадри 16:10 у 1920×1080 — `scale=1728:1080,pad=1920:1080:96:0`, бо обрізання знизу ховає toast.
  Доказ: `specs/2026-12-19-eval-pipeline/eval-pipeline-demo.mp4`.
  Update 2026-12-23: виняток — блок Merge на GitHub, бо без входу його немає. Знято панеллю, де ввійшов власник: з `resize_window` 1440×900
  знімок уже 1280×799 і лежить файлом у `tool-results/` сесії; текст читається з `document.documentElement.style.zoom='1.5'`. Пастка
  склейки: `concat` з `-c copy` для кліпів, зібраних різними командами, дав правильну тривалість, але після перемотування — чужі кадри.
  Склеювати фільтром `concat` з перекодуванням і перевіряти кадри через `-ss`. Доказ: `specs/2026-12-23-module-l07-demo/module-l07-demo.mp4`.

- **GitHub ruleset зі станом Active може не діяти на жодну гілку** · 2026-12-23 · confirmed
  Ruleset із порожнім списком Target branches виглядає ввімкненим, показує обов'язковий check, а мерж нічого не блокує. Перевіряти не сам
  ruleset, а гілку: `gh api repos/<repo>/rules/branches/<гілка>` (порожньо = не діє) і `mergeStateStatus` PR через GraphQL. Якщо увімкнено
  «Require conversation resolution», `BLOCKED` дає ще й незакритий коментар бота, тож доказ для check — лише із закритими обговореннями.
  Доказ: ruleset 29081813, Donetello/dev-digest#9.

- **Евал агента в CI, що падає швидше ніж за секунду, — це відмова API, а не відповідь моделі** · 2026-12-23 · confirmed
  `workflow tier` писав лише `expected [] to include 'test-writer'` за ~0,6 с (справжній виклик — 7–40 с), а «негативний» кейс при цьому
  зелений. Причина — ліміт ключа OpenRouter у секретах Actions: `403 Key limit exceeded`; текст видно тільки в `devdigest-review`, який
  бере той самий ключ. Баланс акаунта й локальний ключ цього не показують. Доказ: Actions runs 51310328085, 51310321591.

- **Сесія, запущена з іншої сесії в тій самій теці, не може писати в `.claude/`** · 2026-12-13 · confirmed
  `Write` у `.claude/skills/**` відхилено: «This session only shares the folder, so it can't edit them»; `docs/` і решта
  репозиторію доступні. Що робити: завдання про скіли, агентів чи hooks давати сесії, яку відкрив сам власник; інакше файли
  готуються поза репозиторієм, а копіює їх власник. Доказ: створення скіла `workflow-retro`.

- **Cross-model рев'ю плану: працює лише OpenRouter; повні файли коду з номерами рядків окупаються** · 2026-12-14 · confirmed
  Copilot CLI авторизовано, але на цій підписці всі перевірені `gpt-*` і `gemini-*` дають «not available», а `--model auto`
  веде на `mai-code-2-flash`; ключ OpenAI відповідає 429 `credit_balance_exhausted`. Спрацював скрипт у scratchpad: spec,
  ui, plan і 19 файлів коду з номерами рядків (278 тис. символів) → `openai/gpt-6.2-sol`, 130 с, $0.27. Планер перевірив
  15 знахідок: 8 прийняв, 7 частково. Найцінніші — зі звірки плану з кодом (`JobRunner` звільняє слот, а обробник працює далі;
  правка `clone()` стерла б клон, що саме створюється). Доказ: `specs/2026-12-14-onboarding-generator/plan-review.md`.

- **`run-checks.mjs` після комітів показує `packages: none` і PASS, нічого не перевіривши** · 2026-12-14 · confirmed
  Скрипт дивиться на незакомічені зміни. Якщо робота комітиться по ходу, потрібен `--base <коміт до роботи>`; у виводі звіряти
  рядок `packages:`. Доказ: той самий стан дав `packages: none … PASS`, а з `--base 3944b53` — `server, client, reviewer-core`.

- **`server: lint` падає через чужі репозиторії в `server/clones/`** · 2026-12-14 · confirmed
  Клони репозиторіїв, доданих у DevDigest, лежать у `server/clones/` (тека в `.gitignore`), а `eslint .` заходить і туди. Доки
  там були лише TS-проєкти, помилок не було; `expressjs/express` дав 671 (`require()` заборонено). До наших файлів це не
  стосується: перевірка `npx eslint . --ignore-pattern "clones/**"`. Кандидат: додати `clones/**` в `ignores` у `server/eslint.config.mjs`.
  Update 2026-12-14 (пізніше): зроблено, `clones/**` в `ignores`; `pnpm lint` у `server` проходить, хоча клон `express` на місці.

- **Плагін `skill-creator`: старий CLI його не завантажує, а `run_eval.py` не працює на Windows** · 2026-12-17 · confirmed
  `claude plugin marketplace add` на CLI 2.1.87 падає: `owner/repo` → SSH `Host key verification failed`, HTTPS-URL →
  `marketplace.json: Invalid schema: plugins.301.source`. Бінарник застосунку (`$CLAUDE_CODE_EXECPATH`, 2.1.347) з HTTPS-URL
  ставить плагін нормально, але старий CLI далі показує `failed to load` — його треба оновити (`claude update`).
  Окремо: `scripts/run_eval.py` (перевірка тригера опису) робить `select.select` на pipe, а на Windows це `OSError`
  (перевірено мінімальним прикладом, сам скрипт не запускався). Запускати його у WSL або міряти активацію через `evals/`.

- **Порівняння «зі скілом / без»: субагент без скіла все одно бачить його опис** · 2026-12-17 · confirmed
  Проєктний скіл є в переліку кожного субагента, і опис `unit-testing` сам називає правила — базовий варіант зіпсовано.
  Що робити: на час прогонів прибрати теку скіла з `.claude/skills` (зі звіреною копією), варіанту зі скілом дати шлях до
  копії без `evals/` (там критерії), а перед запуском пробним субагентом перевірити перелік: одразу після видалення скіл
  ще був у ньому, за хвилину — вже ні. Окремі сесії через `claude -p` і `pnpm eval` тут не підуть без входу: `claude auth
  status` → `loggedIn: false` (застосунок залогінений окремо). Доказ: дві проби 2026-12-17, `evals/results/unit-testing-workspace`.
  Update 2026-12-19: приклад коду в SKILL.md агенти копіюють дослівно, разом зі слабкими місцями. Приклад про коментар
  над відкладеним `expect` мав `advanceTimersByTimeAsync(3000)` одним кроком — один із 6 прогонів скопіював його в тест
  backoff, і мутант «затримка не росте» вижив. Перевіряти приклади скіла так само, як тести. Доказ: `iteration-2`.
  Update 2026-12-19: видалення теки допомагає не завжди. Пізніше в тій самій сесії дві проби підряд (кілька хвилин після
  `rm`) усе ще бачили `unit-testing` з описом: перелік скілів, схоже, кешується на сесію. Надійно: базові прогони — з
  окремої сесії, відкритої в теці поза репозиторієм (`start_session` з `cwd`; шлях — у `\`-формі, бо `/`-форму
  застосунок відхиляє як «іншу назву теки»). Доказ: `iteration-3`.
  Update 2026-12-19: підтверджено для `pnpm exec vitest run skills/unit-testing`: обидва кейси падають за ~1 с з текстом
  `Not logged in · Please run /login` (у тесті це видно як провал grounding-гейту, а не як помилку входу).
  `CLAUDE_CODE_OAUTH_TOKEN` у середовищі немає. Варіанти: `claude /login` (або `claude setup-token` → змінна), чи
  `EVAL_BACKEND=openrouter` + `EVAL_MODEL`: ключ OpenRouter уже лежить у `~/.devdigest/secrets.json`.
  Ще про перенесення кейсів skill-creator у `evals/`: `skillTask` іде без інструментів, тож grader'и «тести проходять»,
  «тест < 500 мс», «тести падають, коли <мутант>» суддя з тексту не перевірить. Їх переписано як наявність відповідного
  assert'а або прийому в тестовому файлі (`evals/skills/unit-testing/unit-testing.cases.ts`).
  Update 2026-12-19: те саме для `agentTask` через `pnpm eval:repeat agents/test-writer -n 5 --label v1`: 5 прогонів по
  ~0,3 с, `turns 1`, `tok_out 0`, підсумок `0/5` і збережений `results/repeat-v1.json` — виглядає як справжній baseline.
  Перед `eval:delta` дивитися `tok_out` у підсумку repeat: 0 означає «не залогінено», а не «агент провалив кейс».
  Update 2026-12-19 (пізніше): розв'язано так: власник зробив `claude /login` у своєму терміналі й запустив `eval:repeat`
  звідти. Справжній v1: `tok_out` ≈ 3000, 2/5. Сесія застосунку при цьому сама прогони не запускає.

- **Кейси евалів із шаблону L06 перевіряють чужий репозиторій** · 2026-12-19 · confirmed
  У першому CI-прогоні `evals.yml` (PR #6) кейси `architecture-reviewer` і три trace-кейси `workflow`, що прийшли з
  `upstream/l06-evals`, упали не через модель. Вони чекають правил `inward-only-dependencies` / `reviewer-core-zero-io` і
  файлів `server/docs/api-contracts.md`, `reviewer-core/docs/pipeline.md`, `reviewer-core/insights/gotchas.md`, а в нас
  цього немає. Наш агент на diff неіснуючих файлів чесно відповідає «Cannot review». Що робити: фікстура агента — diff
  СПРАВЖНЬОГО файлу (перевірка `git apply --check`), правила — з наших SKILL.md/CLAUDE.md. `agentTask` знімає Bash, тож
  промпт має сказати, що diff і є зміною. Trace-кейси націлювати на те, куди ведуть наші CLAUDE.md (`*/INSIGHTS.md`,
  `reviewer-core/README.md`). Доказ: Actions run 50480976680, `evals/agents/architecture-reviewer/fixtures/`.
  Update 2026-12-19: локально нові кейси проходять (3/3 агента, 6/6 workflow на `anthropic/claude-haiku-4.5`), але є дві
  пастки. (1) З Bash сесії застосунку дочірній SDK бере авторизацію хоста зі змінних `CLAUDE_CODE_*`: кожен кейс за ~6 с
  дає `401 Invalid API key: this is not an OpenRouter API key`, хоча ключ `sk-or-…`. Лік: перед прогоном `unset` усіх
  `CLAUDE*` і `ANTHROPIC_BASE_URL`. (2) На Windows `filesRead` мав `\`, і trace-кейс «файл не прочитано» падав, хоча файл
  прочитано. Виправлено в `run-claude.ts`: шлях нормалізується до `/`.
  Update 2026-12-23: кейс «pipeline task … reviewer-core/README.md» упав у PR #8, і це не лише шум: `reviewer-core/CLAUDE.md` давав README
  голим посиланням, і модель називала його «варто перевірити». Пряма вказівка «перед зміною пайплайна прочитай» дала локально 9/10 проти 4/6
  (вибірка мала). Промах, що лишився: модель не відкриває сам `reviewer-core/CLAUDE.md`. Job `workflow` не блокує: у PR він червоний, а run
  зелений, тож шукати падіння через `gh pr checks`, а не `gh run list`. Доказ: Actions run 51296279181.

- **Скіл-евал на deepseek: повтор не лікує стабільний промах, а пункти «чогось немає» — монетка** · 2026-12-19 · confirmed
  `skill unit-testing`, кейс `pr-classifier-answer`, двічі поспіль у CI дав 0.78 < 0.8 (runs 50480976680, 50483375208).
  Обидва рази провалено той самий пункт: «другий запит до моделі містить відхилену відповідь». Скіл казав тільки
  «перевір, що повтор був», і deepseek писав `toHaveBeenCalledTimes(2)`. Другий промах щоразу був інший і з порожнім
  evidence: рубрика судді вимагала дослівну цитату, а відсутність `vi.mock` процитувати неможливо. Виправлено: у
  SKILL.md §4 — перевіряти й вміст запиту, який код відсилає моделі назад; у `llm-judge.ts` — правило для пунктів про
  відсутність (`absent: …`). Після цього локально `pr-classifier-answer` пройшов 3/3. Перш ніж перезапускати червоний
  скіл-евал, порівняй провалені пункти між прогонами: той самий пункт двічі означає прогалину, а не шум.
  Відкрите: `pull-files-retry` на deepseek сам по собі ~1 з 5 дає 0.7: модель не крокує таймерами й не перевіряє
  `Bearer`, хоча скіл про це каже. Це розкид моделі, і поріг 0.8 від нього не захищений.

## Recurring Errors & Fixes

- **`pnpm eval:repeat` / `eval:benchmark` падають на Windows з `spawn pnpm ENOENT`** · 2026-12-19 · confirmed
  `evals/src/run-vitest.ts` запускав `spawn("pnpm", ["exec", "vitest", …])` без shell, а на Windows `pnpm` — це `pnpm.cmd`.
  Процес падав на першому прогоні, а `echo $?` після `;` показував 0. Виправлено: vitest запускається як
  `process.execPath node_modules/vitest/vitest.mjs …`; `shell: true` не годиться, бо розбиває `-t` з пробілами.
  Доказ: `countTests(['agents/test-writer/test-writer.eval.ts'])` → 1, `pnpm typecheck` → 0.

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

### 2026-12-10
Набір субагентів розширено з трьох до семи (`plan-verifier`, `architecture-reviewer`, `test-writer`, `doc-writer`) за
планом `specs/agents-set/plan.md`; обмеження чотирьох нових тримає один параметризований `agent-guard.mjs` (allowlist
Bash, політика шляхів на агента, 185 кейсів `node --test`). Проєктні агенти в сесії були недоступні (її відкрито в
батьківській теці), тож дослідження, план і реалізацію виконував `general-purpose` за текстом відповідних агентів.
Не перевірено: чи нові агенти завантажуються і чи їхні frontmatter-hooks спрацьовують у живій сесії (чек-лист — Task 7
плану).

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
- **`agent-guard.mjs` не знає поточної теки: `cd e2e && npm test` проходить** · 2026-12-10 · open
  Allowlist дозволяє `npm test` для `test-writer` і `plan-verifier` за текстом команди, а в `e2e/` це `tsx run.ts` —
  браузерний прогін проти запущеного стека (перевірено: обидві політики дають `exit=0`). Зараз стримує лише текст
  агентів. Наступний крок: вирішити, чи блокувати `cd` в `e2e` для цих політик або звіряти `cwd` із входу hook'а.
  Update 2026-12-10: закрито того ж дня. Guard бере стартову теку з `cwd` входу hook'а, простежує `cd` у тексті
  команди й пускає тести лише з `client` / `server` / `reviewer-core` (lint і typecheck — ще з `e2e`); де теку з
  тексту не видно (`cd $X`, після `||`, у конвеєрі, `&`, here-document, `$(...)`) — блокує. Та сама вада стосувалася
  `server/clones/<repo>` (чужі репозиторії): `npm test`, `pnpm lint` і однойменний `scripts/check-shared-sync.mjs`
  звідти теж проходили — закрито разом. Лишилося: `planner-write-guard.mjs` досі звіряє шлях до двох check-скриптів
  суфіксом (`node server/clones/acme/scripts/check-shared-sync.mjs` → `exit=0`). Доказ: `agent-guard.test.mjs`,
  розділ «where a script runs» (267 кейсів, 0 падінь; до правки 47 із них падали).
- **Стики `spec-creator` → `implementation-planner` → `plan-verifier`: дві діри в ланцюжку** · 2026-12-13 · open
  (1) Планер повертає «needs the spec» у `spec-creator`, а той затверджену специфікацію не змінює: будь-яке уточнення
  стає новим `SPEC-NN`; статусу `superseded` немає, тож стара лишається `approved` і придатною до планування. (2) `ui.md`
  верифікатор не читає (рядки лише з AC/NFR), тож тексти й стани екрана без критерію ніхто не звіряє. Знайдено читанням
  агентів, живцем не перевірено: жодної специфікації зі `Spec ID` ще немає. Наступний крок: рішення власника про
  Amendments / `superseded` і критерій-посилання на `ui.md`. Доказ: `spec-creator.md:30,314`, `implementation-planner.md:153`,
  `plan-verifier.md:96`.
  Update 2026-12-13: закрито в текстах агентів. Поправка лишає той самий `SPEC-NN` і номери критеріїв (таблиця
  `### Amendments`), `superseded` не планується; розділ `ui.md`, на який посилається критерій, дає рядки `U<n>` у
  верифікатора. Бік `spec-creator` перевірено прогоном на тимчасовій специфікації; планер і верифікатор з поправкою та
  `U<n>` живцем ще не запускалися.
  Update 2026-12-13 (аудит ланцюжка): ще два відкриті стики. (3) `implementer.md` не приймає список знахідок рев'ю, лише
  задачі плану, тож виправлення двічі вносила основна сесія без повторного запуску рев'юерів. (4) Жива перевірка UI дає
  `Not verifiable`, тому `CONFORMS` (умова для `implemented`) не отримали ні Smart Diff (`INCOMPLETE`), ні Blast Radius
  (`DOES NOT CONFORM`, ще й 2 `Not met`). Наступний крок: рішення власника про режим виправлень і повторної перевірки.
  Update 2026-12-13 (пізніше): (3) закрито в текстах: режим виправлення в `implementer`, повторна перевірка в
  `plan-verifier`, порядок у skill `run-plan`; живцем не запускалося. (4) частково: живу перевірку робить основна сесія, але
  верифікатор однаково дає `INCOMPLETE`, а `implemented` вимагає `CONFORMS` — чи досить такого доказу, вирішує власник.
  Update 2026-12-13 (ще пізніше): skill `run-plan` замінено коротшим `implement`: до 3 раундів виправлень із повторним рев'ю,
  без `test-writer`; `architecture-reviewer` переведено на `sonnet` заради вартості — якість його знахідок звірити з Opus-рев'ю.
  Update 2026-12-14 (SPEC-02): бік планера з поправкою пройдено живцем: рев'ю плану знайшло двозначність у AC-39 і AC-41 →
  `draft` → `spec-creator` вніс два рядки в `### Amendments` (номери ті самі) → `approved`, планер оновив план. Верифікатор з
  поправкою та `U<n>` ще попереду.
  Update 2026-12-19 (SPEC-04): поправку до раунду питань планера пройдено ще раз — `approved` → `draft` → той самий
  `spec-creator` (продовжений через SendMessage, не новий) вніс 6 рядків `### Amendments` → `approved` → планер писав план
  з відповідями. Пастка: поправка сама може породити нову позначку `[Q-n]` (тут Q-19 про видаленого host-агента) — перед
  повторним затвердженням grep `\[(Q|P)-[0-9]+` по `spec.md` і `ui.md`. Ще: рекомендацію планера, що змінює помітну
  поведінку (дедлайн 180 с на трайал), варто вносити в spec, інакше верифікатору нема з чим звірити.
