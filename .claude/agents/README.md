# Agents

Субагенти Claude Code для цього репозиторію. Кожен файл `<name>.md` у цій папці — один агент: frontmatter задає модель
і інструменти, тіло — його правила. Цей README — карта набору: хто за що відповідає, що кому дозволено, що агент приймає
і що віддає. Повні правила тут не повторюються — вони у файлах агентів. Якщо обмеження агента тримає ще й hook, про
це сказано в розділі «Чим це тримається».

## Набір

| Агент | Модель | Відповідає за | Не робить |
|---|---|---|---|
| [researcher](researcher.md) | `sonnet` | Відповідь на одне дослідницьке питання з доказами: по репозиторію (де що лежить, як працює потік, хто кого викликає) або зовнішнє (документація, версії, сумісність, порівняння варіантів) | Не змінює файли, не пропонує виправлення як зроблене, не делегує |
| [spec-creator](spec-creator.md) | `opus` | Специфікація однієї фічі до плану: аналізує запит, джерела дизайну від власника і код; спершу питає блокувальне, після відповідей пише чернетку `spec.md` (і `ui.md`, якщо є екран) з критеріями в EARS, підказкою верифікації до кожного й таблицею traceability, а решту питань і пропозиції щодо UX ставить у її тексті; факти, яких бракує, шукає через `researcher` | Не вигадує продуктових рішень; пропозиція стає вимогою лише за згодою власника; не пише код і план; не затверджує власну специфікацію і не змінює затверджених |
| [implementation-planner](implementation-planner.md) | `opus` | Implementation Plan за вже наявними вимогами: спершу перевіряє вимоги проти коду й повертає питання, рекомендації, як зробити краще, і питання про режим (multi-agent чи single-agent); після відповідей власника пише `plan.md` — задачі в порядку залежностей, skills для кожного файлу, обмеження проєкту, команди перевірки, розподіл між агентами | Не пише, не доповнює, не виправляє і не затверджує специфікацій (це `spec-creator`); не пише код і тести; не вирішує, що має робити продукт, і не обирає режим за власника |
| [implementer](implementer.md) | `sonnet` | Виконання готового плану задача за задачею, запуск наявних перевірок, звіт із доказами | Не проєктує і не пише план; не комітить і не відкриває PR; не робить рев'ю архітектури та безпеки |
| [plan-verifier](plan-verifier.md) | `sonnet` | Перевірка готового коду проти плану (і spec) пункт за пунктом: кожен крок, файл, обмеження, команда перевірки й критерій отримує рядок із вердиктом із закритої шкали та власноруч зібраним доказом; зворотне трасування змін, яких немає в плані | Не змінює файли; не критикує дизайн, не радить і не виправляє; сам нічого не «вейвить» |
| [architecture-reviewer](architecture-reviewer.md) | `sonnet` | Read-only рев'ю архітектури зміни: запускає перевірки меж проєкту (шари onion, межі імпортів ESLint, синхронність `vendor/shared`) і читає змінений код там, де інструменти сліпі; знахідка = правило, місце, доказ, походження, severity | Не має `Write`/`Edit`; не дає патчів, лише напрям; не оцінює стиль, продуктивність і безпеку |
| [pr-reviewer](pr-reviewer.md) | `inherit` (модель сесії) | Одна партія `/pr-self-review`: змінені файли проти одного review-скіла; віддає JSON зі знахідками. Запускає лише скіл, по агенту на партію | Не змінює файли; не перевіряє критичні знахідки (це `general-purpose` на моделі сесії) і не виносить вердикт (це `verdict.mjs`) |
| [test-writer](test-writer.md) | `sonnet` | Тести для наявного коду в стилі сусідніх: client (компоненти й unit), server (unit та integration), reviewer-core; запуск своїх тестів і звіт із доказами | Не чіпає прод-код, конфіги тестів і `package.json`; не бере очікувані значення з коду; не послаблює коректний тест, що падає; не пише e2e-сценарії |
| [doc-writer](doc-writer.md) | `sonnet` | Документація для розробників про реалізовані фічі: explanation, reference і how-to сторінки з Mermaid-діаграмами, розкладені по `docs/` за фіксованою таблицею | Пише лише `*.md` у теках документації; не описує заплановане чи непідтверджене в коді; не править код, специфікації, `CLAUDE.md`, `INSIGHTS.md`, README пакетів |

Чому така модель у нових агентів (офіційної відповідності «модель → роль» немає):

- `spec-creator` — `opus`: знайти, чого бракує в дизайні й запиті, — це судження, а пропуск тут іде далі в план, код і
  перевірку.
- `plan-verifier` — `sonnet`: строгість дає процедура (рядок → вердикт → доказ), а не судження; рядків багато, запуск
  після кожної реалізації.
- `architecture-reviewer` — `sonnet` (до 2026-12-13 — `opus`; рішення власника заради вартості): половину чек-листа
  інструменти не бачать, тож хибних чи пропущених знахідок може стати більше. Страхують докази в кожній знахідці, перевірка
  її implementer'ом перед виправленням і `/pr-self-review` перед PR. Якщо рев'ю почне помічати дурниці — повернути `opus`.
- `pr-reviewer` — `inherit`, тобто модель сесії (R1-P1 у [ledger.md](../../docs/retro/ledger.md)). Заміряно 2026-12-15 на
  одній партії з 3 відомими знахідками: `sonnet` двічі не повідомив жодної, хоча ці рядки прочитав; Opus 5.5 дав 2. Вартість
  знижує сам агент (старт ~10 тис. токенів замість ~70 тис. у `general-purpose`), а не дешевша модель. Тому й
  `/pr-self-review` запускай у сесії на сильній моделі.
- `test-writer` — `sonnet`: пише код за зразком сусідніх тестів і фіксованою процедурою, як implementer; викликається
  часто.
- `doc-writer` — `sonnet`: пише лише підтверджені факти за таблицею розміщення; процедура обмежує простір рішень.

## Як вони з'єднані

```text
                          (за потреби)
основна сесія ──питання──▶ researcher ──звіт──▶ основна сесія
основна сесія ──запит + джерела дизайну──▶ spec-creator ──блокувальні питання──▶ основна сесія ──▶ ВЛАСНИК відповідає
      (бракує фактів: spec-creator ──по одному питанню──▶ researcher × 1-4 паралельно ──звіти──▶ spec-creator)
основна сесія ──відповіді──▶ spec-creator ──spec.md (draft) з Q-N і P-N у тексті──▶ ВЛАСНИК відповідає
основна сесія ──відповіді──▶ spec-creator ──spec.md без позначок──▶ ВЛАСНИК затверджує ──▶ Status: approved
основна сесія ──затверджена spec (або вимоги)──▶ implementation-planner ──питання, рекомендації, режим──▶ основна сесія ──▶ ВЛАСНИК відповідає
основна сесія ──відповіді──▶ implementation-planner ──plan.md поруч зі spec──▶ ВЛАСНИК переглядає план
─────────── новий чат: /implement <plan.md> ───────────
основна сесія ──план + до 5 задач──▶ implementer ──код, тести своїх критеріїв + Implementation Report──▶ основна сесія
      (прохід за проходом; лінії однієї хвилі - паралельно, по одному implementer'у на лінію)
основна сесія ──▶ node scripts/run-checks.mjs (повний набір перевірок, один раз)
основна сесія ──план + spec + стан коду──▶ plan-verifier ──Verification Matrix──▶ основна сесія         ┐
основна сесія ──змінені файли + план──▶ architecture-reviewer ──Architecture Review──▶ основна сесія     │ паралельно,
основна сесія ──▶ /code-review: помилки в коді                                                          │ один стан коду
основна сесія ──▶ браузер: критерії з Verify: demonstration                                             ┘
ЦИКЛ, до 3 раундів, доки є Not met / critical / major / помилка:
  основна сесія ──усі знахідки одним списком──▶ implementer (режим виправлення) ──Fix Report──▶ основна сесія
  основна сесія ──▶ run-checks.mjs ──▶ повторне рев'ю лише виправленого: ті рецензенти, що мали знахідки
      (зміна дизайну чи вимоги, незгода агентів, знахідка пережила два виправлення ──▶ ВЛАСНИК)
основна сесія ──підсумок──▶ ВЛАСНИК: /pr-self-review, коміт
─────────── за потреби, окремо ───────────
основна сесія ──критерії без тесту, наявна фіча──▶ test-writer ──тест-файли + Test Report──▶ основна сесія
основна сесія ──фіча + план/spec/звіти──▶ doc-writer ──docs/**.md + Docs Report──▶ основна сесія ──▶ ВЛАСНИК комітить
```

- Агенти не викликають один одного: артефакти між ними передає основна сесія. Єдиний виняток — `spec-creator` сам запускає
  `researcher` (кілька паралельно, по одному питанню на кожного); решті восьми `Agent` заборонено. Звіт дослідника для нього —
  наводка: місця в коді, на які спирається критерій, він відкриває сам. Якщо запустити `researcher` не вийшло, зовнішні
  питання приходять у його повідомленні рядком **Треба дослідити** — їх запускає основна сесія й повертає звіти.
- Кожен стартує з порожнім контекстом і бачить лише своє завдання та `CLAUDE.md`. Тому план мусить містити все, що
  потрібно implementer'у, а звіт — усе, що потрібно наступному читачеві.
- `spec-creator` працює раундами, бо субагент не може говорити з власником: доки є блокувальні питання, він
  повертає лише `Blocking questions` і нічого не пише; далі пише чернетку, де решта питань (`[Q-N: …]`) і пропозиції
  (`[P-N: …]`) стоять у тексті. Основна сесія ставить їх власнику дослівно (не відповідає за нього) і повертає відповіді
  тому самому агентові через `SendMessage` — аналіз дизайну лишається в його контексті. Якщо запускаєш його заново,
  передай і попередні питання. Статус `approved` ставить основна сесія лише після прямої згоди
  власника, `implemented` — після `plan-verifier` з `CONFORMS` і згоди власника.
- Уточнити затверджену, але ще не реалізовану специфікацію — це **поправка**: власник погоджується, основна сесія повертає
  `Status: draft`, `spec-creator` змінює лише зачеплене й додає рядок у `### Amendments` (номери критеріїв зберігаються),
  власник затверджує знову; якщо план уже є, `implementation-planner` доопрацьовує його. Нова специфікація із
  `Supersedes:` — лише коли стару реалізовано або змінилася мета фічі; коли власник затвердив нову, основна сесія ставить у
  старій `Status: superseded` і `Superseded by: SPEC-NN`.
- Запит може не дійти до специфікації: на дрібну правку `spec-creator` відповідає `No spec needed` із вимогами `R-N` (їх
  одразу бере `implementation-planner`), а кілька незалежних фіч в одному запиті — блокувальне питання про поділ.
- `implementation-planner` теж працює раундами. Перший запуск повертає `Questions before the plan`: зауваження до вимог,
  питання, рекомендації і питання «мультиагентний режим чи single-agent прохід?». Основна сесія ставить їх власнику (за
  нього не відповідає, режим теж не обирає) і повертає відповіді тому самому агентові через `SendMessage`. Відповідь, що
  змінює поведінку, описану у spec, спершу йде до `spec-creator` як поправка, а не в план.
- Режим виконання записано в шапці плану, розподіл — у його розділі **Execution**. Single-agent: один `implementer`
  виконує всі задачі по порядку. Multi-agent: основна сесія запускає по одному `implementer` на лінію і передає шлях до
  плану, хвилю, лінію й номери задач; наступну хвилю починає, лише коли попередня завершена і її перевірки пройшли.
  Паралельні лінії не мають спільних файлів і не працюють в одному пакеті чи в парі `server` / `reviewer-core`: інакше
  typecheck і тести одного агента читали б недописаний код іншого. Перевірки після реалізації в обох режимах однакові.
- Джерела дизайну дає власник: текстовий опис, Figma, наявний код, репозиторій. Посилання на Figma агент не відкриє —
  передай експорт кадрів або скріншоти; чужий репозиторій за URL спершу клонуй у тимчасову теку й передай шлях.
- Запакований дизайн (`DevDigest Design (standalone).html`) основна сесія спершу розпаковує поза репозиторієм:
  `node scripts/unpack-design.mjs "<файл>.html" <тимчасова тека>` — і передає агентові шлях до теки.
- `spec-creator` і `implementation-planner` власник запускає вручну, окремо. Порядок після плану тримає skill
  [`implement`](../skills/implement/SKILL.md): у новому чаті `/implement <шлях до plan.md>`. Схема вище — його короткий вигляд; розійшлися — правий skill.
- Один прохід implementer'а — не більше п'яти задач: агент на кожному кроці перечитує весь свій контекст, тож два
  короткі проходи дешевші за один довгий.
- `plan-verifier` і `architecture-reviewer` нічого не змінюють, тож ідуть паралельно на одному стані коду, разом із
  `/code-review`. Перший відповідає на питання «чи зроблено те, що написано в плані», другий — «чи не порушено межі
  проєкту», третій — «чи правильно працює код»: помилок перші два не шукають.
- Виправлення після рев'ю робить implementer у режимі виправлення, а не основна сесія: її контекст найдорожчий.
- У циклі виправлень повторну перевірку робить новий рецензент того самого типу: основна сесія дає йому відкриті знахідки
  дослівно, звіт про виправлення і змінені файли. Старого продовжують через `SendMessage`, лише якщо він відповів менш ніж
  5 хвилин тому: далі його кеш згасає, і весь контекст оплачується знову. Implementer на кожен раунд — новий.
- `test-writer` у `/implement` не входить (рішення власника, 2026-12-13, заради вартості): тести своїх критеріїв пише
  implementer, а критерії без тесту названо в підсумку. Якщо запускаєш `test-writer` до повторної перевірки, передай його
  звіт `plan-verifier`'у — файли з нього позначаються `Extra (declared by test-writer)`.
- Рев'ю безпеки — досі окремий агент, якого в цій папці немає: `implementation-planner` та `implementer` залишають для нього розділ **For reviewers**, а
  `architecture-reviewer` — рядок у **Not checked**.
- `doc-writer` документує лише реалізоване: найкращий вхід для нього — план і матриця `plan-verifier` (рядки `Met`),
  але кожне твердження він усе одно підтверджує в коді сам.
- `test-writer` і `doc-writer` можна викликати й окремо від конвеєра (для наявної фічі) — з тим самим входом.
- Записи в `INSIGHTS.md` робить основна сесія (skill `engineering-insights`); `spec-creator`, `implementer`,
  `test-writer` і `doc-writer` подають лише кандидатів.

## Дозволи

| Інструмент | researcher | implementation-planner | implementer | plan-verifier | architecture-reviewer | test-writer | doc-writer |
|---|---|---|---|---|---|---|---|
| `Read`, `Grep`, `Glob` | так | так | так | так | так | так | так |
| `Bash` | лише перегляд (git-історія, `ls`, `wc`, `find`) і один наявний тест або typecheck | лише перегляд і дві read-only перевірки: `check-shared-sync.mjs`, `check-layers.mjs` | так: перевірки з плану; без змін git-стану, середовища і без правок файлів через shell | перегляд; `run-checks.mjs`; тести, typecheck і lint пакета; `check-layers.mjs`, `check-shared-sync.mjs`; `node --test <файл>.test.mjs`; `docker info` | перегляд; `check-layers.mjs`, `check-shared-sync.mjs`; `pnpm lint`, `pnpm exec eslint`, typecheck | перегляд; тести, typecheck і lint пакета; `check-layers.mjs`, `check-shared-sync.mjs`; `docker info` | лише перегляд |
| `Write` | ні | лише `[<модуль>/]specs/<feature>/plan*.md`; `spec.md` і `ui.md` — ні | так | ні | ні | лише тестові файли: `client/src/**/*.test.ts(x)` (крім `vendor/`), `server/test/*.test.ts`, `reviewer-core/test/*.test.ts`; нові файли в `client/src/test/`, `server/test/helpers/`, `reviewer-core/test/helpers/` (наявні, які відстежує git, — ні) | лише `*.md` у `docs/` і `<pkg>/docs/`, крім `docs/skills/**`, `docs/agent-prompts/*-reviewer.md`, `CLAUDE.md`, `INSIGHTS.md`, `INSIGHTS-archive.md` |
| `Edit` | ні | ні | так | ні | ні | ті самі шляхи, що й `Write` | ті самі шляхи, що й `Write` |
| `WebSearch`, `WebFetch` | так | ні | ні | ні | ні | ні | ні |
| `NotebookEdit`, `Skill`, `Agent` | ні | ні | ні | ні | ні | ні | ні |

Bash у чотирьох нових агентів — це allowlist у hook'у, а не опис у тексті:

| Команда | plan-verifier | architecture-reviewer | test-writer | doc-writer |
|---|---|---|---|---|
| Перегляд: `cd`, `pwd`, `ls`, `wc`, `cat`, `head`, `tail`, `grep`, `rg`, `diff`, `sort`, `uniq`, `cut`, `echo`, `printf`, `which`, `stat`, `file`, `du`, `find` без дій; `git` — лише підкоманди перегляду; версії `node` / `pnpm` / `npm`, `pnpm ls` / `why` | так | так | так | так |
| `node scripts/check-shared-sync.mjs`, `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (можна `--all`) | так | так | так | ні |
| `pnpm lint`, `pnpm typecheck`, `npm run typecheck` (без додаткових аргументів), `pnpm exec eslint …` | так | так | так | ні |
| `pnpm test …`, `pnpm exec vitest run …`, `pnpm vitest run …`, `npm test …` | так | ні | так | ні |
| `node --test <файл>.test.mjs` (один тестовий файл) | так | ні | ні | ні |
| `node scripts/run-checks.mjs` лише з `--pkg`, `--base`, `--it`, `--fresh` | так | ні | ні | ні |
| `docker info` (лише ця форма) | так | ні | так | ні |
| Усе інше: `rm`, `mv`, `cp`, `sed`, `curl`, `npx`, `bash`, скрипти за шляхом (`./scripts/*.sh`), `docker` в інших формах, `pnpm add` / `install` / `dlx`, зміни git-стану, PowerShell | ні | ні | ні | ні |

Для дозволених `node` / `pnpm` / `npm` заборонені аргументи, що пишуть або запускають: `--update*` (у т. ч.
`--update-baseline`), `-u`, `--fix*`, `--cache*`, `--write*`, `-o`, `--out*`, `--coverage*`, `--watch*`, `-w` і ті, що
відкривають сервер чи порт налагодження (`--ui`, `--open`, `--api`, `--inspect*`, `--browser*`, `--standalone`);
`vitest` без `run` (watch-режим); перенаправлення `>` / `>>` (крім `/dev/null` і `2>&1`); аргументи через `$VAR`,
`$(...)` чи `xargs`. Пакетні команди запускаються як `cd <pkg> && <cmd>`: `pnpm --dir` / `-C` не дозволені.

Запуск скриптів прив'язаний до теки, бо виконує те, що в цій теці написано: `npm test` в `e2e/` — це браузерний прогін
проти живого стека, а в `server/clones/` лежать чужі репозиторії. Hook бере стартову теку з `cwd` свого входу і
простежує `cd` у тексті команди:

- тести — лише з `client`, `server`, `reviewer-core` (саме тека пакета, не підтека);
- lint і typecheck — з тих самих тек і з `e2e` (там є тільки `npm run typecheck`);
- `check-shared-sync.mjs` і `check-layers.mjs` — лише файли цього репозиторію, куди б не вказував шлях;
- `node --test` — файл усередині репозиторію, не з `node_modules` і не з `server/clones`.

Якщо з тексту не видно, де команда виконається, запуск блокується: `cd` зі змінною, після `||`, у конвеєрі чи за
ключовим словом (`then cd …`), фонове завдання (`&`), here-document, запуск усередині `$(...)`. `cd` після `&&` діє
лише до кінця цього ланцюжка `&&`.

У `spec-creator` (окремо, щоб не розширювати таблиці): `Read`, `Grep`, `Glob` — так; `Bash` — лише перегляд;
`Write` та `Edit` — лише `spec.md` і `ui.md` у `specs/<YYYY-MM-DD>-<feature>/` (кілька модулів) або
`<модуль>/specs/<YYYY-MM-DD>-<feature>/` (один), і лише поки специфікація має `Status: draft`. Hook'а в нього немає: ці межі тримає тільки текст агента (рішення
власника, 2026-12-13), тож після його роботи варто глянути `git status`. `Agent` — так, але
лише тип `researcher`: це теж тримає тільки текст, бо перелік типів у `Agent(…)` для субагента не діє (A1).
`WebSearch`, `WebFetch`, `NotebookEdit`, `Skill` — ні: у веб ходить `researcher`.

У `pr-reviewer` (теж окремо): `Read`, `Grep`, `Glob` — так; `Bash` — рядок «Перегляд» із таблиці вище і ще лише
`node .claude/skills/pr-self-review/scripts/route.mjs --brief <skill> <n>`; усе інше — ні. Межі тримають frontmatter і hook.

Чим це тримається:

- **Frontmatter** (`tools`, `disallowedTools`) — перелік інструментів для всіх дев'яти агентів. У рецензентів
  (`plan-verifier`, `architecture-reviewer`, `pr-reviewer`) `Write` та `Edit` немає взагалі.
- **Hook** (PreToolUse, підключений у frontmatter агента) — два скрипти:
  - [`planner-write-guard.mjs`](../hooks/planner-write-guard.mjs) — лише `implementation-planner`: пропускає
    запис тільки у файл плану (специфікації блокує), а в Bash — лише команди перегляду і дві read-only перевірки
    (allowlist). Перевірка: `node --test .claude/hooks/planner-write-guard.test.mjs`.
  - [`agent-guard.mjs`](../hooks/agent-guard.mjs) — `test-writer`, `doc-writer`, `architecture-reviewer`,
    `plan-verifier`, `pr-reviewer`. Один параметризований скрипт із таблицею політик `POLICIES`: ім'я політики приходить другим
    аргументом (`args` у frontmatter), а якщо його немає — з `agent_type` у вході hook'а. Політика задає дозволені
    шляхи запису (у рецензентів — жодного: це другий шар під frontmatter) і allowlist команд Bash із таблиці вище;
    `NotebookEdit` і `PowerShell` блокуються завжди. Невідома або відсутня політика — блок (fail closed, «guard
    misconfigured»); порожній або зламаний вхід — пропуск (fail open, як у сусідніх hooks); чужий `agent_type` —
    hook нічого не робить. Перевірка: `node --test .claude/hooks/agent-guard.test.mjs`.

  Обидва hook'и перевіряють текст команди і шляху, а не виконання: це не пісочниця. Дозволені інструменти самі
  виконують код (vitest запускає тести, `node --test` — тестовий файл) і лишають побічні файли (кеш vitest у
  `node_modules/.vite`, `*.tsbuildinfo`) — це прийнято. Hooks із frontmatter працюють лише в довіреній папці: у
  недовіреній обмеження тримаються тільки на `tools` / `disallowedTools` і тексті агента.
- **Текст агента** — усе інше. Read-only Bash лише текстом тримається в researcher і spec-creator; implementer hook'а
  не має, тож усі його обмеження (do-not-touch, git, середовище) — це його правила. У нових агентів текст тримає те,
  чого hook не бачить: не послаблювати тести, брати очікувані значення з вимог, писати лише підтверджене в коді, не
  давати патчів і порад.

Skills агенти читають як файли через `Read` (`.claude/skills/<name>/SKILL.md`), а не через інструмент `Skill`.

Новий агент недоступний до кінця ходу, в якому створено його файл; на наступному ході він з'являється сам (перевірено
2026-12-13). Якщо не з'явився — перезапусти сесію, відкривши її саме в `dev-digest`. Обхід через
`general-purpose` («прочитай файл агента і дій за ним») знімає обмеження frontmatter і hook — див. запис у
[INSIGHTS.md](../../INSIGHTS.md) «Новий агент із `.claude/agents/` недоступний у сесії, в якій його створено».

## Вхідні та вихідні артефакти

| Агент | Вхід | Вихід | Якщо вхід непридатний |
|---|---|---|---|
| researcher | Одне конкретне питання, межі пошуку, що читач зробить із відповіддю | Лише фінальне повідомлення: звіт `Repository research` або `External research` (обидва режими — два звіти і `Combined conclusion`). Розділи: Answer, Findings з доказами (`path:line`, команда, URL), References / Sources, Not found (завжди), Open questions | `Clarification needed` — до п'яти питань, без дослідження |
| spec-creator | Запит власника; джерела дизайну від нього (текстовий опис, Figma як експорт, наявний код, репозиторій), якщо є екран; з другого запуску — відповіді власника; для поправки — специфікація, повернена в `draft`, і що саме змінити | Є блокувальні питання: лише повідомлення `Blocking questions` — до 7 (знайдене, чому блокує, варіанти, рекомендація). Немає: `spec.md` зі `Status: draft` і, за потреби, `ui.md`; решта питань `[Q-N]` і до 5 пропозицій щодо UX `[P-N]` — у тексті й у розділі Open questions; повідомлення `Draft ready` (з підсумком досліджень, результатом self-check і кандидатами в INSIGHTS; схеми — «не відрендерено») або `Amendment ready`. Після відповідей — та сама чернетка без позначок | `Cannot specify` — фічі не видно; `No spec needed` — правка замала, у відповіді вимоги `R-N`; обидва нічого не пишуть |
| implementation-planner | Шлях до `spec.md` зі `Status: approved` (і `ui.md` поруч; специфікація без статусу вважається затвердженою) або, для невеликої зміни без spec, вимоги в самому запиті; з другого запуску — відповіді власника | Раунд 1: лише повідомлення `Questions before the plan` — зауваження до вимог, до 7 питань, до 5 рекомендацій, питання про режим виконання з рекомендацією, припущення. Раунд 2: файл `plan.md` поруч зі spec, без spec — `specs/<feature>/plan.md` або `<модуль>/specs/<feature>/plan.md` (чи `plan-<suffix>.md` поруч із наявним планом) і коротке повідомлення `Plan ready`: підсумок, режим, задачі, покриття вимог, skills, припущення, відкриті питання, неперевірене | `Cannot plan` — вимог немає, spec не затверджена або поведінку довелося б вигадати; нічого не пише |
| implementer | Шлях до плану і номери задач одного проходу, не більше п'яти (без номерів — перші п'ять невиконаних); якщо є лінії — ще хвиля і лінія. Режим виправлення: шлях до плану і перелік знахідок з ID замість номерів | Незакомічені зміни в робочому дереві; позначені `- [x]` кроки у файлі плану; фінальне повідомлення `Implementation Report` зі статусом `DONE` / `PARTIAL` / `BLOCKED`: задачі, змінені файли, перевірки з доказами, відхилення, незроблене, For reviewers, INSIGHTS candidates | `Cannot start` — нічого не змінює |
| plan-verifier | Шлях до плану (обов'язково); шлях до spec (типово — `spec.md` поруч із планом, якщо є); стан коду (типово — незакомічені зміни проти `HEAD`, або діапазон чи base ref); за бажанням — звіт implementer'а чи test-writer'а, але лише як твердження | Лише фінальне повідомлення `Verification` з висновком `CONFORMS` / `DOES NOT CONFORM` / `INCOMPLETE`: база (план, spec, `HEAD`, діапазон), лічильники, матриця (ID, джерело, вимога дослівно, критерій успіху, метод I/A/D/T, доказ, вердикт `Met` / `Not met` / `Not verifiable` / `Waived`, розбіжність), Reverse trace (`Extra`), Spec items not in the plan, Broken verification steps, Open questions. Файлів не пише | `Cannot verify` — нічого не перевіряє |
| architecture-reviewer | Межі зміни (типово — незакомічені зміни проти `HEAD`; або base ref, напр. `origin/main`; або перелік файлів); за бажанням — шлях до плану (його **For reviewers**) | Лише фінальне повідомлення `Architecture Review` з вердиктом `BLOCKING ISSUES` / `NO BLOCKING ISSUES`: запущені перевірки, Findings (Rule, Location, Evidence, Detected by, Origin, severity `critical` / `major` / `minor`, Why it matters, Direction), Pre-existing, Questions, Not checked (завжди). Файлів не пише | `Cannot review` — без рев'ю |
| pr-reviewer | Бриф рев'юера з `pr-self-review/references/reviewer-brief.md` з номером партії, більше нічого | Лише JSON: `batch` і `findings` | Немає плану чи невідома партія — `route.mjs --brief` завершується помилкою, її й повертає |
| test-writer | Що тестувати (файли, модуль або фіча в `client/src`, `server`, `reviewer-core`); джерело очікуваної поведінки (план, `spec.md`, критерії приймання, Zod-контракт у `vendor/shared`, задокументований API або поведінка, названа в завданні); за бажанням — види тестів | Нові або змінені тестові файли в робочому дереві (незакомічені); фінальне повідомлення `Test Report` зі статусом `DONE` / `PARTIAL` / `BLOCKED` і кількістю possible defects: Tests written (звідки кожне очікуване значення), Runs (з invert-check кожного нового файлу), Possible defects, Skills applied, Not done / not verified, INSIGHTS candidates | `Cannot start` — нічого не змінює (зокрема без джерела очікувань, для цілі поза трьома пакетами і для `e2e/specs/*.flow.json`) |
| doc-writer | Фіча і хоча б одне з: шлях до плану, spec, звіт implementer'а, матриця plan-verifier'а, шляхи коду; за бажанням — аудиторія або сторінка, яку оновити | Нові або оновлені `*.md` у `docs/` чи `<pkg>/docs/` (і рядок в індексі `README.md` тієї теки); фінальне повідомлення `Docs Report` зі статусом `DONE` / `PARTIAL` / `BLOCKED`: Pages written, Statements and evidence (`path:line`), Not documented, Diagrams (усі — «not rendered»), Proposed edits outside my paths, INSIGHTS candidates | `Cannot document` — нічого не пише |

Що з плану читає implementer: спільні розділи (**Decisions**, **Skills the implementer will apply**, **INSIGHTS applied**,
**Global Constraints**, **Out of scope**) і лише свої задачі в **Tasks** (файли, Consumes / Produces, кроки з командою
перевірки). Тому кожна задача має бути зрозуміла без інших, а весь план — не більший за 30 КБ. **Execution** і
**Verification** читає основна сесія.

Що з плану читає plan-verifier: кожен крок кожної задачі в **Tasks**, кожен файл зі списків **Files**, кожен пункт
**Global Constraints**, кожен рядок **Verification**, кожен пункт **Out of scope** — і кожен критерій приймання зі
`spec.md`, якщо він є (без spec — кожен рядок `R-N` із **Requirements**). Якщо критерій посилається на розділ `ui.md`,
кожен елемент, текст і стан цього розділу — теж рядок (`U<n>`). З кожного виходить окремий рядок матриці; де spec і план розходяться, старший spec.

## Джерела правил: spec-creator

| Правило агента | Джерело |
|---|---|
| Розділи специфікації, шапка `Spec ID` / `Status` / `Supersedes` | Шаблон власника, 2026-12-13. Підрозділи `###` в **Inputs and provenance** і таблиці — доповнення агента: туди лягає взаємодія модулів і журнал рішень |
| П'ять патернів EARS англійською: WHEN, WHILE, IF … THEN, WHERE, слово «shall» | Правила власника, 2026-12-13; першоджерело — Mavin, Wilkinson, Harwood, Novak, «Easy Approach to Requirements Syntax (EARS)», IEEE RE'09 (за посиланням власника, тут не перечитувалося) |
| Блокувальні питання до написання, решта в тексті чернетки; пропозиція — не вимога | Рішення власника, 2026-12-13; межа «блокує / не блокує» — сформульована в агенті |
| Тека `<дата>-<фіча>`, `SPEC-NN` у шапці; специфікація англійською; схеми workflow, комунікація між сервісами й контракти — так, деталі імплементації — ні | Рішення власника, 2026-12-13 |
| Джерела дизайну: текстовий опис, Figma, наявний код, репозиторій — дає власник | Рішення власника, 2026-12-13 |
| У кореневому `specs/` — лише фічі кількох модулів | Рішення власника, 2026-12-13; [specs/README.md](../../specs/README.md) |
| Аналіз дизайну: прогалини, corner cases, взаємодія модулів, UX | Запит власника, 2026-12-13; конкретний чек-лист — складений під цей продукт, не із зовнішнього джерела |
| Писати лише в теки специфікацій свого модуля | Запит власника, 2026-12-13; без hook'а, лише правилами в тексті агента — його ж рішення того дня |
| `e2e/specs/` не для специфікацій | `e2e/CLAUDE.md` |
| Дизайн читати розпакованим, без браузера | `INSIGHTS.md` «Макет `DevDigest Design (standalone).html` не відкрити в браузері панелі»; [`unpack-design.mjs`](../../scripts/unpack-design.mjs) |
| Недовірені входи | `reviewer-core/CLAUDE.md` (`wrapUntrusted`); шаблон власника |
| Три skills і умова для кожного; решту не читати | Рішення власника, 2026-12-13. [`ux-states-a11y`](../skills/ux-states-a11y/SKILL.md); [`security`](../skills/security/SKILL.md) — лише два розділи, бо скіл написано під Express / MongoDB / JWT; [`mermaid-diagram`](../skills/mermaid-diagram/SKILL.md) |
| Поправка (`### Amendments`) проти нової специфікації; статус `superseded`; критерій на кожен обов'язковий розділ `ui.md`; перевірка розміру; дані й споживачі, що були до фічі | Рішення власника, 2026-12-13, за аналізом стиків із `implementation-planner` і `plan-verifier` |
| Фіча з LLM: гарантії коду — критерії, якість тексту — NFR із прикладами, мірою й порогом | Те саме рішення; власне правило агента |
| Факти шукають `researcher`'и, кілька паралельно | Запит власника, 2026-12-13. Вкладений запуск двох `researcher` перевірено пробою того дня; глибина й те, що перелік типів в `Agent(…)` субагента не обмежує, — A1. Поріг «коли запускати» і межа в чотири — власне правило агента |
| `INSIGHTS.md` — лише модулів, яких стосується фіча | Запит власника, 2026-12-13; [CLAUDE.md](../../CLAUDE.md) («Далі читати»: кореневий — для наскрізного) |
| Підказка `Verify:` до кожного критерію та NFR, `### Traceability`, перелік областей NFR, фінальний self-check | Запит власника, 2026-12-13; методи підказки — ті самі, що в [plan-verifier.md](plan-verifier.md) (I / A / D / T); перелік областей складено під цей продукт |
| Схеми не рендеряться; синтаксичні пастки Mermaid | Ті самі правила, що в [`doc-writer`](doc-writer.md) («Diagram rules»): міняєш одне — перевір друге |

## Джерела правил: implementation-planner

Агент (до 2026-12-13 — `planner`; старі плани й записи називають його так) не вводить власних інженерних правил — він
збирає в план ті, що вже записані в проєкті. Нижче — де саме.
Для `researcher`, `implementation-planner` та `implementer` зовнішніх джерел у репозиторії не зафіксовано; вони є у skills (їхні
`references/`). Для чотирьох нових агентів зовнішні джерела наведено в їхніх розділах нижче.

| Правило агента | Джерело |
|---|---|
| Лише план, нічого з боку специфікації; перевірка вимог, уточнення й рекомендації до плану; питання про multi-agent чи single-agent | Запит власника, 2026-12-13; заборону писати специфікації тримає ще й [`planner-write-guard.mjs`](../hooks/planner-write-guard.mjs) |
| Питання повертаються повідомленням, власнику їх ставить основна сесія | Розділ «Як вони з'єднані» цього README; той самий порядок, що у `spec-creator` |
| План до 30 КБ, прохід до 5 задач, до 10 правил зі skills і до 2 skills «Open» | Власне правило; підстава — `INSIGHTS.md` «Економити токени implementer'а на тестах: не там вузьке місце» та «Implementer звітує «Skills applied», не відкривши жодного `SKILL.md`»; зразок обсягу — [`specs/conventions/plan.md`](../../specs/conventions/plan.md) |
| Паралельні лінії — без спільних файлів і не в одному пакеті | Власне правило агента; підстава — `server` споживає `reviewer-core` як вихідники ([CLAUDE.md](../../CLAUDE.md), `reviewer-core/CLAUDE.md` «Gotchas») |
| Порядок читання, карта пакетів, команди, do-not-touch | [CLAUDE.md](../../CLAUDE.md) і `CLAUDE.md` пакетів: [server](../../server/CLAUDE.md), [client](../../client/CLAUDE.md), [reviewer-core](../../reviewer-core/CLAUDE.md), [e2e](../../e2e/CLAUDE.md), [mcp](../../mcp/CLAUDE.md) |
| Читати `INSIGHTS.md` кореня і зачеплених пакетів | Розділ «Далі читати» в кожному `CLAUDE.md`; самі журнали: [корінь](../../INSIGHTS.md), [server](../../server/INSIGHTS.md), [client](../../client/INSIGHTS.md), [reviewer-core](../../reviewer-core/INSIGHTS.md), [e2e](../../e2e/INSIGHTS.md) |
| Які skills керують якими файлами; записи з `"review": false` не враховуються | [`pr-self-review/routing.json`](../skills/pr-self-review/routing.json) — той самий файл використовує рев'ю |
| Шарування бекенду, порядок задач «зсередини назовні», нуль нових порушень | [`onion-architecture/SKILL.md`](../skills/onion-architecture/SKILL.md), його `scripts/check-layers.mjs` і `known-violations.json`; `server/CLAUDE.md` («Конвенції») |
| Розміщення клієнтського коду, напрям імпортів, дані через `lib/hooks/*`, тексти через next-intl, `ROUTES` | [`frontend-ui-architecture/SKILL.md`](../skills/frontend-ui-architecture/SKILL.md); `client/CLAUDE.md` («Команди», «Конвенції») |
| Міграції лише генеруються і не застосовуються при старті | [`.claude/rules/migrations.md`](../rules/migrations.md); `CLAUDE.md` («Gotchas», «Do-not-touch») |
| `vendor/shared` — дві копії, зміна однакова в обох і перевірка синхронності | `CLAUDE.md` («Do-not-touch»); `scripts/check-shared-sync.mjs` і `scripts/shared-sync-baseline.json`; `INSIGHTS.md` «`vendor/shared` — це дві фізичні копії, а не один пакет» |
| Вендорений код не редагується | `CLAUDE.md` («Do-not-touch») |
| `reviewer-core` чистий, grounding gate не обходиться, `wrapUntrusted` | `reviewer-core/CLAUDE.md` («Конвенції», «Do-not-touch») |
| `e2e/specs/` — виконувані сценарії без LLM і без змін seed-даних | `e2e/CLAUDE.md` («Карта», «Gotchas», «Do-not-touch») |
| Секрети не потрапляють у git і БД | `CLAUDE.md` («Gotchas»); `server/CLAUDE.md` («Gotchas») |
| Позначати перевірки, яким потрібен Docker | `server/CLAUDE.md` («Команди»: `*.it.test.ts`); `e2e/CLAUDE.md`; [TESTING.md](../../TESTING.md) |
| Відомі падіння тестів — не регресії | `server/INSIGHTS.md` «8 серверних unit-тестів падають на Windows ще до будь-яких змін» |
| Місце плану та рівень деталізації | [specs/README.md](../../specs/README.md); зразок — [`specs/conventions/plan.md`](../../specs/conventions/plan.md) |
| Skills читати файлами, без інструмента `Skill` | `INSIGHTS.md` «Skill `engineering-insights` не викликається через інструмент Skill» |
| Один файл на виході, Bash лише для перегляду | Власна межа ролі; виконує [`planner-write-guard.mjs`](../hooks/planner-write-guard.mjs) |

## Джерела правил: implementer

Implementer виконує план, тож перше джерело для нього — сам план (**Global Constraints**, **Skills**, **Verification**).
Решта правил спирається на ті самі файли проєкту.

| Правило агента | Джерело |
|---|---|
| Правила skills бере з таблиці плану; `SKILL.md` відкриває лише там, де **Open** = yes; для файлу поза таблицею — за `routing.json` | Таблиця **Skills the implementer will apply**; [`pr-self-review/routing.json`](../skills/pr-self-review/routing.json); підстава — `INSIGHTS.md` «Implementer звітує «Skills applied», не відкривши жодного `SKILL.md`» |
| Прохід до 5 задач; перевірки лише своїх задач, повний набір — `run-checks.mjs` в основній сесії; режим виправлення | Запит власника, 2026-12-13; skill [`implement`](../skills/implement/SKILL.md) |
| Файли змінювати лише через `Edit` / `Write`, не через shell | `INSIGHTS.md` «Вихідні файли у checkout мають CRLF» (Update 2026-12-08: скрипти обнулили й зіпсували файли) |
| Do-not-touch: міграції, обидві копії `vendor/shared`, вендорений код | `CLAUDE.md` («Do-not-touch»); [`.claude/rules/migrations.md`](../rules/migrations.md); `server/CLAUDE.md`, `client/CLAUDE.md` («Do-not-touch») |
| Не послаблювати перевірки, щоб пройти | Файли, які заборонено чіпати: `known-violations.json` і `depcruise.onion.cjs` у [`onion-architecture`](../skills/onion-architecture/SKILL.md), `scripts/shared-sync-baseline.json`, межі модулів в ESLint (`server/CLAUDE.md`, `client/CLAUDE.md`, «Команди») |
| Не міняти середовище: без `docker compose down -v`, без `db:migrate` / `db:seed` поза планом | `CLAUDE.md` («Gotchas»); `INSIGHTS.md` «Docker-том і `down -v`» |
| Перевірки після останньої задачі для кожного пакета | «Команди» в `CLAUDE.md` кожного пакета і його `package.json`; `scripts/check-shared-sync.mjs` |
| Для перевірок `server` потрібні встановлені залежності `reviewer-core` | `reviewer-core/CLAUDE.md` («Gotchas»: пакет споживається як TypeScript-вихідники через alias) |
| Перевірки з Docker — лише за планом і за наявності Docker | `server/CLAUDE.md` («Команди»); `e2e/CLAUDE.md` («Команди»); [TESTING.md](../../TESTING.md) |
| Сторонній тест, що падає, звіряти з відомими падіннями і не лагодити | **Global Constraints** плану; `server/INSIGHTS.md` «8 серверних unit-тестів падають на Windows ще до будь-яких змін» |
| Не писати `INSIGHTS.md`, подавати кандидатів | `CLAUDE.md` («Далі читати»: журнал веде skill [`engineering-insights`](../skills/engineering-insights/SKILL.md)); `INSIGHTS.md` «INSIGHTS.md захищено від перезапису hook'ом» |
| Не запускати `pr-self-review`, не робити рев'ю | [`pr-self-review/SKILL.md`](../skills/pr-self-review/SKILL.md) — лише вручну (`/pr-self-review`); рев'ю — окремі агенти |
| Skills читати файлами, без інструмента `Skill` | `INSIGHTS.md` «Skill `engineering-insights` не викликається через інструмент Skill» |
| Без комітів, push і PR; лише задачі з плану; при розбіжності плану й коду — зупинитись і звітувати | Власна межа ролі: план — це дизайн, комітить власник |

## Джерела правил: спільне

Правила, однакові для чотирьох нових агентів (`plan-verifier`, `architecture-reviewer`, `test-writer`, `doc-writer`).
Зовнішні джерела зібрано дослідженням 2026-12-10; implementation-planner і implementer їх повторно не перевіряли (external, not
re-verified); правила сформульовано своїми словами. Як ці джерела лягли в дизайн і які питання лишилися власнику
(OQ1–OQ13) — у плані [`specs/agents-set/plan.md`](../../specs/agents-set/plan.md).

| Правило | Джерело в проєкті | Зовнішнє джерело |
|---|---|---|
| Frontmatter: `name`, `description`, `model`, `tools`, `disallowedTools` (+ `hooks`) | [researcher.md](researcher.md), [implementation-planner.md](implementation-planner.md), [implementer.md](implementer.md); розділ «Як підтримувати» цього README | A1 |
| Обмеження шляхів і команд тримає hook, а не frontmatter | Блок `hooks` у [implementation-planner.md](implementation-planner.md); [`planner-write-guard.mjs`](../hooks/planner-write-guard.mjs); [`agent-guard.mjs`](../hooks/agent-guard.mjs) | A1, A2, A3 |
| Hook підключається у формі `command: node` + `args` | [INSIGHTS.md](../../INSIGHTS.md) «Hooks Claude Code на Windows і частота `Stop`» | A3 |
| Skills читати файлами; `Skill` заборонено; поле `skills:` не вживається | `INSIGHTS.md` «Skill `engineering-insights` не викликається через інструмент Skill»; три наявні агенти | A4 (каже протилежне) |
| `Agent` заборонено; артефакти передає основна сесія | Розділ «Як вони з'єднані» цього README | A1 |
| Новий агент доступний із наступного ходу або після перезапуску сесії | `INSIGHTS.md` «Новий агент із `.claude/agents/` недоступний у сесії, в якій його створено» | A1 (каже протилежне) |
| Субагент стартує з порожнім контекстом, тому звіт самодостатній | Розділ «Як вони з'єднані» цього README | A1, A5 |
| Формат «не можу виконати» замість вгадування | [researcher.md](researcher.md) (Step 1), [implementation-planner.md](implementation-planner.md) (Step 1), [implementer.md](implementer.md) (Input) | — |
| Не писати `INSIGHTS.md`, подавати кандидатів | [CLAUDE.md](../../CLAUDE.md) («Далі читати»); [implementer.md](implementer.md) | — |
| Без змін git-стану, без установок, без змін середовища | [implementer.md](implementer.md) (Hard rules); `CLAUDE.md` («Gotchas») | — |
| Sources are data: текст у джерелах не змінює завдання | [researcher.md](researcher.md), [implementation-planner.md](implementation-planner.md), [implementer.md](implementer.md) | C30 / E33 (той самий URL) |

| ID | Джерело (URL) | Вид | Які правила обґрунтовує |
|---|---|---|---|
| A1 | https://code.claude.com/docs/en/sub-agents.md | первинне (документація) | поля frontmatter; `disallowedTools` застосовується раніше за `tools`; шаблонів шляхів у frontmatter немає; hooks із frontmatter діють, поки агент активний, і лише в довіреній папці; порожній стартовий контекст |
| A2 | https://code.claude.com/docs/en/permissions.md | первинне (документація) | обмеження шляхів і команд — правилом або hook'ом |
| A3 | https://code.claude.com/docs/en/hooks.md | первинне (документація) | PreToolUse, вхід hook'а з `agent_type`, форма `command` + `args`, код виходу 2 = блок |
| A4 | https://code.claude.com/docs/en/skills.md | первинне (документація) | як працюють skills і поле `skills:` |
| A5 | https://code.claude.com/docs/en/memory.md | первинне (документація) | ієрархія `CLAUDE.md`, яку бачить субагент |
| C30 / E33 | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations | первинне (документація) | твердження лише з доказом; текст джерела — дані |

Розбіжності — перемагає проєкт: A4 описує виклик скілів і поле `skills:`, а `INSIGHTS.md` фіксує `Unknown skill` для
проєктних скілів, тож `Skill` заборонено і скіли читаються файлами; A1 каже, що новий агент підхоплюється без
перезапуску, а `INSIGHTS.md` (2026-12-10) — що ні; уточнення 2026-12-13: підхоплюється, але лише з наступного ходу.

## Джерела правил: plan-verifier

Plan-verifier звіряє код із планом, тож перше джерело — формат плану з [implementation-planner.md](implementation-planner.md) («Plan format»):
саме його розділи стають рядками матриці. Методика (рядок → критерій → метод → власний доказ → вердикт) — із
зовнішніх джерел.

| Правило агента | Джерело в проєкті |
|---|---|
| **V1.** Read-only, окремий від автора коду; запускає перевірки, нічого не виправляє | Розділ «Дозволи» цього README; [implementer.md](implementer.md) §6 (самоперевірка — не верифікація) |
| **V2.** Спершу зафіксувати базу: шлях плану і spec, `git rev-parse HEAD`, `git status --short`, діапазон diff | [implementer.md](implementer.md) (зміни лишаються незакоміченими) |
| **V3.** Список рядків — до читання коду: кожен крок задачі, кожен файл `Create` / `Modify` / `Generate` / `Test`, кожен пункт Global Constraints, кожен рядок Verification, кожен пункт Out of scope, кожен критерій spec; складені пункти розщепити; ID і дослівний текст | [implementation-planner.md](implementation-planner.md) «Plan format» (ці розділи є в кожному плані) |
| **V4.** Для рядка — критерій успіху і метод: I (inspection), A (analysis), D (demonstration), T (test) | — (лише зовнішні) |
| **V5.** Докази збирає сам; звіт implementer'а і поставлені `- [x]` — твердження, не доказ | [implementer.md](implementer.md) §3 (чекбокси ставить implementer) |
| **V6.** Зелені тести — необхідна, але не достатня умова; перевірити, що тести, конфіги, `known-violations.json`, `shared-sync-baseline.json`, ESLint-межі не змінено, щоб пройти | [implementer.md](implementer.md) «Never weaken a check to pass it» |
| **V7.** Закрита шкала: `Met`, `Not met`, `Not verifiable`, `Waived` (лише з процитованим письмовим рішенням власника); у зворотному трасуванні — `Extra` | — (лише зовнішні) |
| **V8.** Розбіжність = «вимагалось / спостерігається»; зламана команда перевірки — окрема знахідка від зламаного продукту | — (лише зовнішні) |
| **V9.** Reverse trace: кожен змінений файл чи hunk → хоча б один рядок; решта — `Extra` | `git diff`, `git status` (стан робочого дерева) |
| **V10.** Покриття spec ↔ plan в обидва боки; spec старший за план | [implementation-planner.md](implementation-planner.md) Step 1 (spec як вхід); [specs/README.md](../../specs/README.md) |
| **V11.** Висновок механічно з рядків: `CONFORMS` / `DOES NOT CONFORM` / `INCOMPLETE`; без «майже» | — (лише зовнішні) |
| **V12.** Без критики дизайну, без порад і виправлень; питання до самої spec — в Open questions | [implementer.md](implementer.md) «Stay inside the plan» (дзеркально) |
| **V13.** Результат «усе `Met`» допустимий і не потребує знахідок «для ваги» | [docs/agent-prompts/README.md](../../docs/agent-prompts/README.md) («zero is a good answer» — та сама ідея для рев'юерів продукту) |
| **V14.** Команди: спершу `run-checks.mjs`, далі лише названі в плані; Docker — лише якщо `docker info` успішний, інакше `Not verifiable`; відомі падіння не є `Not met` продукту | [server/INSIGHTS.md](../../server/INSIGHTS.md) («8 серверних unit-тестів падають на Windows…», «Повний `vitest run` може показати інтеграційні файли як skipped»); [implementer.md](implementer.md) §4; allowlist у [`agent-guard.mjs`](../hooks/agent-guard.mjs) |

Зовнішні джерела зібрано дослідженням 2026-12-10; implementation-planner і implementer їх повторно не перевіряли; правила
сформульовано своїми словами.

| ID | Джерело (URL) | Вид | Які правила обґрунтовує |
|---|---|---|---|
| A1 | https://code.claude.com/docs/en/sub-agents.md | первинне (документація) | V1 |
| A2 | https://code.claude.com/docs/en/permissions.md | первинне (документація) | V1 |
| A3 | https://code.claude.com/docs/en/hooks.md | первинне (документація) | V1 |
| D2 | https://www.nasa.gov/sites/default/files/atoms/files/nasa_systems_engineering_handbook_0.pdf | первинне (посібник) | V2, V3, V4, V7, V8, V11 |
| D3 | https://www.nasa.gov/reference/appendix-d-requirements-verification-matrix/ | первинне (посібник) | V3 |
| D4 | https://swehb.nasa.gov/display/SWEHBVD/SWE-052+-+Bidirectional+Traceability | первинне (посібник) | V7, V9 |
| D5 | https://ieeecs-media.computer.org/media/education/swebok/swebok-v4.pdf | первинне (SWEBOK) | V9 |
| D8 | https://cdn.standards.iteh.ai/samples/70017/559078f9a2634aca84ff0a6aac1498f6/ISO-19011-2018.pdf | первинне (стандарт, зразок) | V1, V7, V8 |
| D12 | https://cdn.standards.iteh.ai/samples/72089/62bb2ea1ef8b4f33a80d984f826267c1/ISO-IEC-IEEE-29148-2018.pdf | первинне (стандарт, зразок) | V10 |
| D13 | https://scrumguides.org/scrum-guide.html | первинне | V3, V11 |
| D14 | https://dannorth.net/blog/introducing-bdd/ | первинне (стаття автора підходу) | V3 |
| D16 | https://vda-qmc.de/wp-content/uploads/2023/12/Automotive-SPICE-PAM-v40.pdf | первинне (стандарт) | V7 — градуйована шкала, лише для процесів; тут не вжито |
| D17 | https://arxiv.org/html/2503.13657v3 | стаття (MAST) | V12, V13 |
| D18 | https://www.anthropic.com/engineering/harness-design-long-running-apps | блог вендора | V1, V11 |
| D19 | https://code.claude.com/docs/en/best-practices | первинне (документація) | V1, V5, V12 |
| D20 | https://raw.githubusercontent.com/obra/superpowers/main/skills/subagent-driven-development/task-reviewer-prompt.md | практичний матеріал | V5, V7, V9 |
| D21 | https://raw.githubusercontent.com/obra/superpowers/main/skills/verification-before-completion/SKILL.md | практичний матеріал | V5 |
| D22 | https://raw.githubusercontent.com/github/spec-kit/main/templates/commands/analyze.md | практичний матеріал | V10, V12, V13 |
| D23 | https://arxiv.org/abs/2503.15223 | стаття, лише анотація | V6, V14 |
| D24 | https://metr.org/notes/2026-03-10-many-swe-bench-passing-prs-would-not-be-merged-into-main/ | первинне (звіт) | V6 |
| D25 | https://arxiv.org/abs/2606.09863 | стаття, лише анотація | V5 |
| D26 | https://arxiv.org/abs/2609.20812 | препринт, лише анотація | V5 |
| D27 | https://arxiv.org/abs/2611.25760 | препринт, лише анотація | V5 |
| D28 | https://metr.org/blog/2025-06-05-recent-reward-hacking/ | первинне (звіт) | V6 |
| D30 | https://arxiv.org/abs/2508.12358 | препринт, лише анотація | V12 |
| D31 | https://arxiv.org/abs/2603.00539 | препринт, лише анотація | V12 |

Розбіжності — перемагає проєкт: D16 пропонує градуйовану шкалу з «частково», але вона описує оцінку процесів, тож
`Partially met` тут немає — рядок розщеплюється на атомарні; повний набір тестів пакета verifier не запускає — лише
команди з плану і дві read-only перевірки.

## Джерела правил: architecture-reviewer

Architecture-reviewer не вводить власних архітектурних правил: знахідкою є лише порушення правила, вже записаного у
файлі проєкту. Зовнішні джерела обґрунтовують спосіб рев'ю (що запускати, як оформити знахідку, що вважати сліпою
зоною), а не самі межі.

| Правило агента | Джерело в проєкті |
|---|---|
| **R1.** Немає `Write` / `Edit`; Bash — перегляд і read-only перевірки (allowlist hook'а); інструменти без cache-прапорців | Розділ «Дозволи» цього README; [`check-layers.mjs`](../skills/onion-architecture/scripts/check-layers.mjs) (пише лише з `--update-baseline`); [`depcruise.onion.cjs`](../skills/onion-architecture/depcruise.onion.cjs) (без `cache`) |
| **R2.** Область = набір змін (типово незакомічене проти `HEAD`; або base ref; або перелік файлів); дієві лише `introduced`, `pre-existing` — окремо | [`routing.json`](../skills/pr-self-review/routing.json) (`baseRef`); [`known-violations.json`](../skills/onion-architecture/known-violations.json); [`scripts/shared-sync-baseline.json`](../../scripts/shared-sync-baseline.json) |
| **R3.** Checklist A — інструменти: `check-layers.mjs` (і `--all` для походження), `pnpm lint` у `server/` і `client/` (зони `import-x/no-restricted-paths`), `node scripts/check-shared-sync.mjs`; цитувати назву правила і рядок виводу | [`onion-architecture/SKILL.md`](../skills/onion-architecture/SKILL.md) крок 5; `server/CLAUDE.md`, `client/CLAUDE.md` («Команди»); [`server/eslint.config.mjs`](../../server/eslint.config.mjs), [`client/eslint.config.mjs`](../../client/eslint.config.mjs); `CLAUDE.md` («Do-not-touch») |
| **R4.** Сліпі зони інструментів: `check-layers` не бачить `*.test.ts`, `src/vendor/` і `client/`; type-only імпорти охоплено; нерозв'язаний імпорт — сліпа пляма, не «ок»; новий верхній маршрут клієнта без рядка в `ROUTES` не покритий; нові серверні модулі покриваються автоматично (`FEATURES`) | `depcruise.onion.cjs` (`options`: `exclude`, `tsPreCompilationDeps`); `client/eslint.config.mjs` (`ROUTES`); `server/eslint.config.mjs` (`FEATURES`) |
| **R5.** Послаблені перевірки в diff: зміни `known-violations.json`, `depcruise.onion.cjs`, `eslint.config.mjs`, `shared-sync-baseline.json`; нові `eslint-disable`, `@ts-ignore` / `@ts-expect-error` | [implementer.md](implementer.md) «Never weaken a check to pass it»; `onion-architecture/SKILL.md` «When the check fails» |
| **R6.** Do-not-touch: правка наявних міграцій, вендореного коду, `vendor/shared` лише з одного боку | `CLAUDE.md` («Do-not-touch»); `routing.json` (`protected`); [`.claude/rules/migrations.md`](../rules/migrations.md) |
| **R7.** Checklist B — читання коду: кільця модуля і «Not checked by the script» (onion); драбина розміщення, напрям `shared -> features -> app`, `'use client'` на листі, дані лише через `lib/hooks/*`, тексти через next-intl (frontend); чистота `reviewer-core` і grounding gate | `onion-architecture/SKILL.md`; [`frontend-ui-architecture/SKILL.md`](../skills/frontend-ui-architecture/SKILL.md) Steps 1–5; `client/CLAUDE.md` («Конвенції»); `reviewer-core/CLAUDE.md` («Конвенції», «Do-not-touch») |
| **R8.** Поля знахідки: ID, Rule (ім'я + файл-джерело), Location `path:line`, Evidence, Detected by (`tool:<name>/<rule>` або `reading`), Origin, Severity, Why it matters, Direction | [`pr-self-review/references/severity.md`](../skills/pr-self-review/references/severity.md); [researcher.md](researcher.md) «Evidence or it is not a finding» |
| **R9.** Severity — шкала проєкту `critical` / `major` / `minor`; `pre-existing` ніколи не `critical`; непідтверджена підозра — у Questions без severity | `pr-self-review/references/severity.md` |
| **R10.** Напрям, а не патч: що і куди перенести, без коду | [researcher.md](researcher.md) («say what and where; do not attempt it»); `onion-architecture/SKILL.md` (таблиця «Move») |
| **R11.** Повтори одного правила зливаються в одну знахідку; розділ «Not checked» обов'язковий | [researcher.md](researcher.md) «Absence is a result» |
| **R12.** Точність важливіша за повноту: краще менше підтверджених знахідок | `pr-self-review/references/severity.md` («Calibration») |
| **R13.** Безпека — не його задача (окремий рецензент); підозри безпеки — лише рядок у Not checked | [implementer.md](implementer.md) (For reviewers); розділ «Як вони з'єднані» цього README |

Зовнішні джерела зібрано дослідженням 2026-12-10; implementation-planner і implementer їх повторно не перевіряли; правила
сформульовано своїми словами.

| ID | Джерело (URL) | Вид | Які правила обґрунтовує |
|---|---|---|---|
| A1 | https://code.claude.com/docs/en/sub-agents.md | первинне (документація) | R1 |
| A2 | https://code.claude.com/docs/en/permissions.md | первинне (документація) | R1 |
| A3 | https://code.claude.com/docs/en/hooks.md | первинне (документація) | R1 |
| C1 | https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html | первинне (стаття автора підходу) | R7 |
| C2 | https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/ | первинне (стаття автора підходу) | R7 |
| C3 | https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/ | первинне (стаття автора підходу) | R7 |
| C4 | https://alistair.cockburn.us/hexagonal-architecture/ | первинне (стаття автора підходу) | R7 |
| C5 | https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md | первинне (документація) | R3 |
| C6 | https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md | первинне (документація) | R4 |
| C7 | https://github.com/sverweij/dependency-cruiser/blob/main/doc/cli.md | первинне (документація) | R1, R2, R5 |
| C8 | https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md | первинне (документація) | R4 |
| C10 | https://github.com/un-ts/eslint-plugin-import-x/blob/master/docs/rules/no-restricted-paths.md | первинне (документація) | R3 |
| C11 | https://github.com/un-ts/eslint-plugin-import-x | первинне (репозиторій) | R3 |
| C13 | https://eslint.org/docs/latest/use/configure/rules | первинне (документація) | R5 |
| C16 | https://www.archunit.org/userguide/html/000_Index.html | первинне (документація) | R2, R4, R8 |
| C17 | https://nextjs.org/docs/app/getting-started/server-and-client-components | первинне (документація) | R7 |
| C18 | https://nextjs.org/docs/app/getting-started/project-structure | первинне (документація) | R7 |
| C20 | https://google.github.io/eng-practices/review/reviewer/looking-for.html | первинне (настанова) | R13 |
| C21 | https://google.github.io/eng-practices/review/reviewer/comments.html | первинне (настанова) | R9, R10 |
| C22 | https://google.github.io/eng-practices/review/reviewer/standard.html | первинне (настанова) | R9 |
| C23 | https://conventionalcomments.org/ | первинне | R9 |
| C24 | https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/sarif-v2.1.0-os.html | первинне (стандарт) | R2, R8 |
| C25 | https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning | первинне (документація) | R8 |
| C26 | https://code.claude.com/docs/en/code-review | первинне (документація) | R11 |
| C27 | https://code.claude.com/docs/en/code-review-pull-requests.md | первинне (документація) | R2, R8 |
| C28 | https://code.claude.com/docs/en/code-review-customize.md | первинне (документація) | R8 |
| C29 | https://github.com/anthropics/claude-plugins-official/blob/main/plugins/code-review/README.md | первинне (README плагіна) | R9, R12 |
| C30 | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations | первинне (документація) | R8, R11 |
| C31 | https://arxiv.org/html/2501.15134v1 | стаття (FSE 2025, industry) | R12 |
| C32 | https://arxiv.org/html/2405.13565 | стаття (AIware 2024) | R12 |

Розбіжності — перемагає проєкт: дослідження пропонує шкалу Blocking / Non-blocking / Pre-existing-FYI / Question, а
в проєкті вже є `severity.md` (`critical` / `major` / `minor`) — взято шкалу проєкту, а походження і підозри винесено
в окреме поле Origin і розділ Questions.

## Джерела правил: test-writer

Test-writer пише тести так, як їх уже пишуть у репозиторії: стратегія — з [TESTING.md](../../TESTING.md), форма — із
сусідніх тестів, правила для файлів — зі skills за `routing.json`. Зовнішні джерела обґрунтовують, чому очікування
беруться з вимог і чому коректний тест, що падає, не чіпають.

| Правило агента | Джерело в проєкті |
|---|---|
| **T1.** Пише лише тестові файли за шаблонами політики; прод-код, конфіги тестів і `package.json` не чіпає; тримає hook | `client/vitest.config.ts`, `server/vitest.config.ts`, `reviewer-core/vitest.config.ts` (`include`); `CLAUDE.md` («Do-not-touch», вендорене); політика `test-writer` у [`agent-guard.mjs`](../hooks/agent-guard.mjs) |
| **T2.** Очікувані значення — з джерела вимог (план, spec, критерії, Zod-контракт `vendor/shared`, задокументований API), а не з читання чи запуску коду під тестом | [specs/README.md](../../specs/README.md); `server/CLAUDE.md` («Схема-first»: схема — це контракт) |
| **T3.** Коректний тест, що падає на наявному коді, = possible defect: не видаляти, не `.skip` / `.todo` / `.fails`, не послаблювати; звітувати | [implementer.md](implementer.md) «Never weaken a check to pass it» |
| **T4.** Типологічно, не за покриттям: happy path + край, що справді важить; тест пишеться, лише якщо ловить клас регресії | [TESTING.md](../../TESTING.md) «Philosophy»; [`react-testing-library/SKILL.md`](../skills/react-testing-library/SKILL.md) «Fewer Tests, Real Scenarios» |
| **T5.** Лише через публічну поверхню: DOM через `screen`, HTTP через `buildApp(...)` + `app.inject()`, експортовані функції | `TESTING.md` («Test behaviour at the seams»); [`onion-architecture/SKILL.md`](../skills/onion-architecture/SKILL.md) крок 4; `server/test/routes-smoke.test.ts` |
| **T6.** Підміняти лише зовнішній світ: server — `src/adapters/mocks.ts` через `buildApp({ overrides })`; reviewer-core — stub `LLMProvider`; client — як найближчий сусідній тест; ніколи не мокати модуль під тестом | `TESTING.md` («Mock the outside world», «Hermetic by default»); `reviewer-core/CLAUDE.md` («Gotchas»); `react-testing-library/SKILL.md`; [`docs/skills/test-quality/over-mocking.md`](../../docs/skills/test-quality/over-mocking.md) |
| **T7.** Поведінка, що залежить від SQL, — `server/test/<area>.it.test.ts` з `dockerAvailable()` / `startPg()`, перевірка читанням рядків назад; контейнер на файл, як у сусідів | `TESTING.md` («Conventions»); `server/CLAUDE.md`; `server/test/helpers/pg.ts`; `onion-architecture/SKILL.md` крок 4 |
| **T8.** Клієнтський тест поруч із компонентом (`_components/<Name>/<Name>.test.tsx`), хелпери — `helpers.test.ts` поруч | `client/CLAUDE.md` («Колокація»); [`frontend-ui-architecture/SKILL.md`](../skills/frontend-ui-architecture/SKILL.md) |
| **T9.** Запити: `screen`, спершу `getByRole` з name, `getByTestId` останнім, без `container.querySelector`; `findBy*` для появи, `queryBy*` лише для відсутності, `waitFor` з однією перевіркою; без ручного `act` / `cleanup`; matchers jest-dom | `react-testing-library/SKILL.md` («Query Priority», «Async Testing», «Anti-Patterns»); `client/src/test/setup.ts` |
| **T10.** Взаємодія — `fireEvent`: `@testing-library/user-event` не встановлено, сусідні тести використовують `fireEvent` | `client/package.json`; сусідні тести в `client/src` |
| **T11.** Без snapshot-тестів | `react-testing-library/SKILL.md` |
| **T12.** Не лишати стану: `vi.mock` на верхньому рівні, `vi.hoisted` для спільних значень, в `afterEach` знімати моки, глобали й фейкові таймери — автоскидання в конфігах немає | `client/vitest.config.ts`, `server/vitest.config.ts` (без `restoreMocks` / `unstubGlobals`); `client/src/test/setup.ts` |
| **T13.** Кожен тест мусить уміти впасти: `await` для async-перевірок, `expect.assertions` / `hasAssertions` у колбеках; для кожного нового файлу один раз інвертувати ключову перевірку і побачити падіння | [client/INSIGHTS.md](../../client/INSIGHTS.md) «Тест „mutateAsync резолвиться після refetch“ проходить і без await у `onSuccess`» |
| **T14.** Прямолінійні тести з літеральними входами й очікуваннями, без логіки, що повторює прод-код | `docs/skills/test-quality/over-mocking.md` (тавтологічні тести) |
| **T15.** Async Server Components у vitest не тестувати — позначити у звіті як справу e2e | `client/CLAUDE.md` («Gotchas») |
| **T16.** Компонент із `useTranslations` рендерити з `NextIntlClientProvider` і потрібними просторами назв | `client/INSIGHTS.md` «Компонент із `useTranslations` ламає тести без `NextIntlClientProvider`»; `ReviewRunAccordion.test.tsx` |
| **T17.** Skills — з `routing.json` і для тест-файлу, і для файлу під тестом; читати `SKILL.md` через Read | [`routing.json`](../skills/pr-self-review/routing.json); [implementer.md](implementer.md) §2 |
| **T18.** Запуск: спершу новий файл, потім набір пакета + typecheck + lint; Docker-тести лише якщо `docker info` успішний; відомі падіння й skipped — не регресія | «Команди» в `server/CLAUDE.md`, `client/CLAUDE.md`, `reviewer-core/CLAUDE.md`; `TESTING.md` («Running locally»); [server/INSIGHTS.md](../../server/INSIGHTS.md) (8 падінь на Windows, skipped) |
| **T19.** Звіт із доказами (команда, тека, рядки виводу); не заявляти «pass» для незапущеного | [implementer.md](implementer.md) (Report, §4); [researcher.md](researcher.md) «Evidence or it is not a finding» |
| **T20.** `e2e/specs/*.flow.json` не пише і `npm test` в `e2e/` не запускає | [e2e/CLAUDE.md](../../e2e/CLAUDE.md); `TESTING.md` |

Зовнішні джерела зібрано дослідженням 2026-12-10; implementation-planner і implementer їх повторно не перевіряли; правила
сформульовано своїми словами.

| ID | Джерело (URL) | Вид | Які правила обґрунтовує |
|---|---|---|---|
| A1 | https://code.claude.com/docs/en/sub-agents.md | первинне (документація) | T1 |
| A2 | https://code.claude.com/docs/en/permissions.md | первинне (документація) | T1 |
| A3 | https://code.claude.com/docs/en/hooks.md | первинне (документація) | T1 |
| A4 | https://code.claude.com/docs/en/skills.md | первинне (документація) | T17 |
| B1 | https://testing-library.com/docs/guiding-principles | первинне (документація) | T5 |
| B2 | https://testing-library.com/docs/queries/about | первинне (документація) | T9 |
| B3 | https://testing-library.com/docs/user-event/intro | первинне (документація) | T10 — радить user-event; тут не вжито |
| B4 | https://testing-library.com/docs/dom-testing-library/api-async | первинне (документація) | T9 |
| B5 | https://testing-library.com/docs/react-testing-library/api | первинне (документація) | T9 |
| B6 | https://testing-library.com/docs/dom-testing-library/api-events | первинне (документація) | T10 |
| B7 | https://v2.vitest.dev/guide/mocking | первинне (документація) | T6, T12 |
| B8 | https://v2.vitest.dev/api/vi | первинне (документація) | T12 |
| B9 | https://v2.vitest.dev/config/ | первинне (документація) | T12 |
| B10 | https://v2.vitest.dev/api/expect | первинне (документація) | T13 |
| B11 | https://nextjs.org/docs/15/app/guides/testing/vitest | первинне (документація) | T15 |
| B12 | https://react.dev/reference/react/act | первинне (документація) | T9 |
| B13 | https://kentcdodds.com/blog/common-mistakes-with-react-testing-library | вторинне | T9 |
| B14 | https://kentcdodds.com/blog/testing-implementation-details | вторинне | T5 |
| B16 | https://kentcdodds.com/blog/write-tests | вторинне | T4 |
| B17 | https://abseil.io/resources/swe-book/html/ch12.html | вторинне (книга) | T5, T14 |
| B18 | https://abseil.io/resources/swe-book/html/ch13.html | вторинне (книга) | T6, T7 |
| B20 | https://arxiv.org/html/2410.21136v1 | препринт | T2 |
| B21 | https://arxiv.org/html/2412.14137 | препринт | T2, T3, T4 |
| B22 | https://arxiv.org/abs/2610.11835 | препринт, лише анотація | T2 |
| B23 | https://arxiv.org/html/2602.00409v1 | стаття (MSR 2026) | T6 |
| B24 | https://arxiv.org/html/2610.14629 | препринт | T3, T13 |
| B26 | https://arxiv.org/abs/2410.10628 | препринт, лише анотація | T14 |
| B27 | https://testing-library.com/docs/guide-disappearance | первинне (документація) | T9 |
| B30 | https://fastify.dev/docs/latest/Guides/Testing/ | первинне (документація) | T5 |
| B32 | https://node.testcontainers.org/quickstart/global-setup/ | первинне (документація) | T7 — радить один старт на прогін; тут не вжито |
| B33 | https://testcontainers.com/getting-started/ | первинне (документація) | T7 |
| B34 | https://node.testcontainers.org/features/containers/ | первинне (документація) | T7 — радить один старт на прогін; тут не вжито |
| D21 | https://raw.githubusercontent.com/obra/superpowers/main/skills/verification-before-completion/SKILL.md | практичний матеріал | T18, T19 |
| D27 | https://arxiv.org/abs/2611.25760 | препринт, лише анотація | T19 |

Розбіжності — перемагає проєкт: B3 і скіл `react-testing-library` радять `user-event`, MSW і `vi.clearAllMocks()` у
`beforeEach`, але `user-event` і MSW не встановлено, а сусідні тести використовують `fireEvent` та
`vi.mock` / `vi.stubGlobal` — діють інструменти й мокання репозиторію (решта правил скілу чинна); B32 і B34 радять
піднімати контейнер раз на прогін, а в репозиторії `startPg()` викликається на файл — як у сусідів.

## Джерела правил: doc-writer

Doc-writer розкладає вміст за таблицею розміщення у власному файлі; таблиця спирається на те, що вже написано про
`docs/` у проєкті. Як ділити вміст на типи, як малювати діаграми й оформлювати ADR — із зовнішніх джерел.

| Правило агента | Джерело в проєкті |
|---|---|
| **W1.** Пише лише `*.md` у дозволених шляхах документації; тримає hook | [docs/README.md](../../docs/README.md) і `docs/README.md` пакетів (`server`, `client`, `reviewer-core`, `e2e`); `server/test/skills-import-domain.test.ts` (читає `docs/skills/**` як фікстуру); [docs/agent-prompts/README.md](../../docs/agent-prompts/README.md); політика `doc-writer` у [`agent-guard.mjs`](../hooks/agent-guard.mjs) |
| **W2.** Лише реалізоване, у теперішньому часі; план і spec — намір, кожне твердження підтвердити в коді (`path:line`), непідтверджене не писати | [specs/README.md](../../specs/README.md) («до реалізації»); [researcher.md](researcher.md) («the code wins») |
| **W3.** Класифікувати вміст за Diataxis (tutorial / how-to / reference / explanation), не змішувати на одній сторінці | — (лише зовнішні) |
| **W4.** Розміщення — лише за таблицею рішень в агенті | `docs/README.md`; `docs/README.md` пакетів; `CLAUDE.md` («Далі читати»); розділи `README.md` пакетів («API map», «Environment», «UI route map») |
| **W5.** Без порожніх заготовок; одна сторінка за раз | — (лише зовнішні) |
| **W6.** Не дублювати — відносне посилання; нову сторінку додати в індекс своєї `docs/README.md` | `docs/README.md` (індекс «Уже тут») |
| **W7.** Діаграми: тип за таблицею скілу, блок `mermaid`, до ~20 вузлів, підписані ребра, підграфи; лише `flowchart`, `sequenceDiagram`, `classDiagram`, `erDiagram`, `stateDiagram-v2`; C4-рівні як `flowchart` із підграфами; заголовок із типом і межами; без `click` і HTML; пастки синтаксису; у ER — однина і повний запис зв'язку | [`mermaid-diagram/SKILL.md`](../skills/mermaid-diagram/SKILL.md) («Diagram Type Decision Guide», «Best Practices»), [`examples.md`](../skills/mermaid-diagram/examples.md) |
| **W8.** Рендер не перевірено: агент не має `mmdc` і мережі, тож у звіті кожна діаграма — «not rendered» | `mermaid-diagram/SKILL.md` («Validation» вимагає Live Editor або `mmdc`) |
| **W9.** ADR — лише для реалізованого рішення з альтернативами, явно описаного у вході; шаблон Status / Context / Decision / Consequences у `docs/adr/` або `<pkg>/docs/adr/`; ADR не переписується, а заміщується новим | `docs/README.md` і `docs/README.md` пакетів («ADR») |
| **W10.** Стиль: друга особа, активний стан, умова перед інструкцією, заголовки sentence case без пропуску рівнів, кожен приклад коду має вступне речення; how-to — нумеровані кроки з дієсловом | — (лише зовнішні) |
| **W11.** Не документація: `INSIGHTS.md`, `CLAUDE.md`, `specs/**`, `docs/skills/**`, промпти рев'юерів, `TESTING.md`, README пакетів — лише пропозиція у звіті | `CLAUDE.md` («Далі читати»); [`engineering-insights/SKILL.md`](../skills/engineering-insights/SKILL.md); `docs/agent-prompts/README.md` («The DB is the source of truth») |
| **W12.** Розбіжність план / spec проти коду — у звіт (код має рацію), а не в документацію | [researcher.md](researcher.md) Step 3a, п. 4 |

Зовнішні джерела зібрано дослідженням 2026-12-10; implementation-planner і implementer їх повторно не перевіряли; правила
сформульовано своїми словами.

| ID | Джерело (URL) | Вид | Які правила обґрунтовує |
|---|---|---|---|
| A1 | https://code.claude.com/docs/en/sub-agents.md | первинне (документація) | W1 |
| A2 | https://code.claude.com/docs/en/permissions.md | первинне (документація) | W1 |
| A3 | https://code.claude.com/docs/en/hooks.md | первинне (документація) | W1 |
| E1 | https://diataxis.fr/start-here/ | первинне | W3 |
| E2 | https://diataxis.fr/compass/ | первинне | W3 |
| E3 | https://diataxis.fr/reference/ | первинне | W3 |
| E4 | https://diataxis.fr/explanation/ | первинне | W3 |
| E5 | https://diataxis.fr/how-to-guides/ | первинне | W3 |
| E9 | https://diataxis.fr/how-to-use-diataxis/ | первинне | W5 |
| E10 | https://c4model.com/diagrams | первинне | W7 |
| E11 | https://c4model.com/diagrams/system-context | первинне | W7 |
| E12 | https://c4model.com/diagrams/container | первинне | W7 |
| E13 | https://c4model.com/diagrams/component | первинне | W7 |
| E14 | https://c4model.com/diagrams/code | первинне | W7 |
| E16 | https://c4model.com/diagrams/notation | первинне | W7 |
| E19 | https://docs.arc42.org/section-5/ | первинне (документація) | W7 |
| E20 | https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions | первинне (стаття автора підходу) | W9 |
| E21 | https://developers.google.com/style/procedures | первинне (настанова зі стилю) | W10 |
| E22 | https://adr.github.io/ | первинне | W9 |
| E23 | https://adr.github.io/madr/ | первинне | W9 |
| E24 | https://developers.google.com/style/highlights | первинне (настанова зі стилю) | W10 |
| E25 | https://learn.microsoft.com/en-us/style-guide/procedures-instructions/writing-step-by-step-instructions | первинне (настанова зі стилю) | W10 |
| E26 | https://developers.google.com/style/tense | первинне (настанова зі стилю) | W2 |
| E27 | https://developers.google.com/style/future | первинне (настанова зі стилю) | W2 |
| E28 | https://developers.google.com/style/timeless-documentation | первинне (настанова зі стилю) | W2 |
| E29 | https://google.github.io/styleguide/docguide/best_practices.html | первинне (настанова) | W4, W6 |
| E30 | https://www.writethedocs.org/guide/writing/docs-principles/ | первинне (настанова) | W4, W6 |
| E31 | https://www.writethedocs.org/guide/docs-as-code/ | первинне (настанова) | W4 |
| E32 | https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax | первинне (документація) | W6 |
| E33 | https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/reduce-hallucinations | первинне (документація) | W2 |
| E34 | https://arxiv.org/abs/2406.14836 | стаття, лише анотація | W2 |
| E35 | https://developer.microsoft.com/blog/do-inconsistent-docs-hurt-ai-coding-agents/ | блог вендора, вторинне | W2, W12 |
| E37 | https://developers.google.com/style/headings | первинне (настанова зі стилю) | W10 |
| E38 | https://developers.google.com/style/code-samples | первинне (настанова зі стилю) | W10 |
| E40 | https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams | первинне (документація) | W7, W8 |
| E41 | https://mermaid.js.org/syntax/entityRelationshipDiagram.html | первинне (документація) | W7 |
| E44 | https://github.com/orgs/community/discussions/70672 | звіт спільноти | W7 |
| E45 | https://mermaid.js.org/intro/ | первинне (документація) | W7 |
| E47 | https://mermaid.js.org/syntax/sequenceDiagram.html | первинне (документація) | W7 |
| E48 | https://mermaid.js.org/syntax/c4.html | первинне (документація) | W7 |
| E49 | https://mermaid.js.org/syntax/flowchart.html | первинне (документація) | W7 |
| E50 | https://mermaid.js.org/config/schema-docs/config.html | первинне (документація) | W7 |
| E52 | https://github.com/orgs/community/discussions/106690 | звіт спільноти | W7 |
| E54 | https://mermaid.js.org/config/accessibility.html | первинне (документація) | W7 |

Розбіжності — перемагає проєкт: скіл `mermaid-diagram` вимагає перевіряти рендер у Live Editor або через `mmdc`, а
агент не має ні мережі, ні `mmdc` — діаграми у звіті позначаються «not rendered»; скіл посилається на `references.md`,
якого в теці немає; README пакетів, де вже є «API map», «Environment» і «UI route map», doc-writer не править, а
пропонує рядки у звіті.

## Як підтримувати

- Новий агент — файл `<name>.md` із frontmatter (`name`, `description`, `model`, `tools`, `disallowedTools`) і рядок у
  таблицях цього README. У README frontmatter не додавати: це документ, а не агент.
- Змінюєш файл із колонки «Джерело» (`CLAUDE.md`, `routing.json`, skill, rule) — перевір відповідне правило в агенті:
  агенти посилаються на джерела, але команди та шляхи з них цитують у своєму тексті.
- Змінюєш дозволи `implementation-planner` — онови і frontmatter, і `planner-write-guard.mjs`: це два незалежні шари.
- Перейменовуєш агента — онови й ім'я, з яким hook порівнює `agent_type`: константу `AGENT` у `planner-write-guard.mjs`
  або ключ у `POLICIES` (`agent-guard.mjs`) і аргумент у frontmatter. Інакше guard мовчки пропускає все.
- Змінюєш дозволи `test-writer`, `doc-writer`, `architecture-reviewer`, `plan-verifier` чи `pr-reviewer` — онови frontmatter агента,
  його політику в `POLICIES` у [`agent-guard.mjs`](../hooks/agent-guard.mjs), кейси в
  [`agent-guard.test.mjs`](../hooks/agent-guard.test.mjs) і таблиці розділу «Дозволи»; потім
  `node --test .claude/hooks/agent-guard.test.mjs` із кореня репозиторію.
- Змінюєш шаблон специфікації чи нумерацію критеріїв у `spec-creator` — перевір `implementation-planner` (покриття
  `AC-N` / `NFR-N`) і `plan-verifier` (рядки `S<n>`, `U<n>`, методи для `Verify:`): вони на них спираються. Статуси й порядок поправок описано
  ще й у [specs/README.md](../../specs/README.md).
- Змінюєш кольори чи компоненти `client/src/vendor/ui` — перевір факти у skill `ux-states-a11y`.
- Змінюєш порядок кроків після плану — прав skill `implement`, а тоді схему в розділі «Як вони з'єднані».
- Змінюєш прапорці `scripts/run-checks.mjs` — онови `RUN_CHECKS_ARGS` в `agent-guard.mjs` і кейси в його тестах.
- Новий агент з обмеженням шляхів або команд — це новий рядок у `POLICIES` (і його ім'я другим аргументом hook'а у
  frontmatter), а не новий hook. Розбір shell у `agent-guard.mjs` — копія з `planner-write-guard.mjs`: правиш один —
  перевір другий.
- Після додавання, перейменування чи зміни frontmatter агента перезапусти сесію: перелік агентів і їхні hooks
  читаються на старті.
