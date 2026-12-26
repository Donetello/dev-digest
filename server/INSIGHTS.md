# INSIGHTS — server

Живий журнал знахідок цього модуля: що неочевидно, що не спрацювало, що повторюється. Дописується skill'ом
`engineering-insights` (`.claude/skills/engineering-insights/`). Правила: тільки в потрібну секцію, один запис = одна
знахідка, дублі розширюємо, а не додаємо; застаріле видаляє людина під час консолідації. Остання ревізія: 2026-11-22.
Наскрізні знахідки проєкту (кілька модулів, Docker, CI, `vendor/shared`) — у [../INSIGHTS.md](../INSIGHTS.md).

Формат запису: `- **<назва>** · YYYY-MM-DD · confirmed|suspected` і 1-3 рядки «симптом → причина → що робити» + доказ.

## What Works
_Підходи й рішення, що спрацювали й неочевидні._

## What Doesn't Work
_Глухі кути й антипатерни: що пробували, чому не вийшло. Найцінніша секція._

## Codebase Patterns
_Конвенції й архітектурні рішення, яких немає в коді чи документації._

- **Рядок `agent_runs` зі статусом `running` означає «живий у цьому процесі»** · 2026-12-07 · confirmed
  Це правда лише завдяки прибиранню при старті (`reapStaleRunningRuns`) і припущенню про один екземпляр API. На це спирається
  `/runs/:id/events`: якщо RunBus не знає запуску, а рядок не `running`, потік віддає збережений журнал і закривається.
  Те саме для `jobs`: при старті `failInterrupted()` позначає `queued`/`running` як `failed`, повторно не запускає.
  Update 2026-12-22: «старт API» — це й unit-тести: `buildApp` у них бере dev-базу за замовчуванням і викликає `reapStaleRuns`
  (`app.ts:104`). Тож `run-checks` чи `pnpm test`, навіть з іншого worktree, посеред живого рев'ю позначає його `failed` без тексту
  помилки й тривалості. Двічі зіпсувало вимір. Що робити: під час живих запусків серверні unit-тести не ганяти ніде.

- **Сигнал скасування JobRunner поки ніхто не слухає** · 2026-12-07 · confirmed
  `ctx.signal` переривається на тайм-ауті, але обробники clone/index у `repos/service.ts` і `repo-intel/service.ts` його
  ігнорують, а `GitClient.clone` сигналу не приймає — завдання після тайм-ауту добігає до кінця. Тайм-аут не повторюється
  навмисно: повтор запустив би другу копію поруч.
  Update 2026-12-07 (етап 3): сигнал тепер доходить до `git.clone` (опція `abort` у simple-git) і до циклів індексатора;
  перерваний запуск лишає попередній індекс недоторканим. Не переривається: `git.sync`, `fetchPullHead`,
  `depgraph.buildEdges`. Перерване індексування не позначає `repo_index_state` як failed — лише рядок `jobs`.

- **Перевірка скасування має стояти перед «видалити й записати наново»** · 2026-12-07 · confirmed
  Індексатор спершу розбирає файли в буфери, потім видаляє старий індекс і пише новий. Скасування між цими кроками без
  перевірки стерло б індекс частковими даними. Перевірки стоять перед `deleteAllForRepo`/`deleteForFiles` і перед записом графа.

- **Порту бракує поля, якого немає у вендореному контракті, — розширювати на сервері** · 2026-12-07 · confirmed
  `CloneOptions` живе у `vendor/shared`, тому `signal` несуть серверні типи в `platform/ports.ts`
  (`AbortableCloneOptions`, `AbortableGitClient`); звичайні моки `GitClient` лишаються сумісними.

- **Модулю потрібне чуже: налаштування моделі фічі читає власний репозиторій, скіл створює наявний `POST /skills`** · 2026-12-08 · confirmed
  Лінт забороняє імпорт сусіднього модуля, тож `conventions` не може взяти ні `settings/feature-models.ts`, ні `SkillsService`.
  Рішення: `ConventionsRepository.getModelChoice` сам читає рядок `feature_models`; скіл із конвенцій зберігає клієнт через
  `POST /skills` із `source: 'extracted'` (тип `convention` ставить `newSkill`; `enabled: true` при створенні = vetted, бо тіло щойно переглянули в модалці;
  без `enabled` — вимкнений і unvetted).
  Дубль читання налаштувань варто винести в порт контейнера, коли з'явиться друга фіча з власною моделлю.

- **Імпорт скіла за URL: порт `UrlFetcher` у `platform/ports.ts`, адаптер ніколи не кидає** · 2026-12-08 · confirmed
  `POST /skills/import/url` → `SkillsService.previewImportFromUrl` → той самий розбір, що й для файла (`parseImport`).
  `resolveSkillUrl` (domain) пускає лише http(s) без логіна/пароля в URL і переписує сторінку GitHub `/blob/` на
  raw.githubusercontent.com, а сторінку gist на `/raw`. `HttpUrlFetcher` читає тіло потоком з лімітом 1 МБ і таймаутом 10 с
  і повертає `{ ok: false, reason }` замість винятків. `text/html` → `html_page`: користувач вставив сторінку замість файла.
  Свідомо НЕ блокуємо localhost і приватні адреси: API слухає лише loopback, URL вставляє сам власник, а локальний
  файл-сервер — нормальний спосіб тримати свої скіли. Якщо API колись слухатиме мережу, сюди треба додати SSRF-фільтр.
  Доказ: `test/skills-url-import.test.ts`, `test/url-fetcher.test.ts`, `test/skills-import.it.test.ts`.

- **Доменне кільце для `check-layers` — це `domain.ts` або `domain/**`, а не `constants.ts`** · 2026-12-10 · confirmed
  Правила чистоти (`domain-is-pure`, `domain-no-frameworks` у `depcruise.onion.cjs`) застосовуються лише до
  `^src/modules/[^/]+/domain(\.ts$|/)`. Дані, від яких залежить чиста доменна функція, поклавши в `constants.ts`,
  випадають з-під перевірки (будь-який імпорт туди дійде до домену непоміченим). Класти їх у `modules/<m>/domain/<name>.ts`
  — `domain.ts` і папка `domain/` уживаються разом. Доказ: правила Smart Diff → `reviews/domain/smart-diff-rules.ts`
  (знахідка F1 architecture-reviewer), `check-layers` 0 нових.

- **`pr_files` пише лише `GET /pulls/:id` — рев'ю PR, який не відкривали в UI, може піти з порожнім diff** · 2026-12-11 · suspected
  Файли PR зберігає `PullsService.getDetail` (`replaceDetail`), а `diff-loader` у рев'ю з них відновлює diff, коли
  git-шлях не дав результату; `fetchPullHead` ніде, крім адаптерів, не викликається. Тож клієнт без UI (MCP, скрипт)
  перед `POST /pulls/:id/review` має викликати `GET /pulls/:id`. Перевірено читанням коду, живцем не відтворено.
  Доказ: `pulls/service.ts:108-124`, `reviews/diff-loader.ts:9,37`; припущення A7 у `specs/mcp-server/plan.md`.
  Update 2026-12-11 (Blast Radius): у dev-БД 5 PR `Donetello/pomrok` (#5–#10) мають 0 рядків `pr_files` — їх не відкривали
  в UI. `GET /pulls/:id/blast` для такого PR не кличе фасад і віддає `reason: 'no_pr_files'`, а MCP — крок «відкрий PR у UI».
  Update 2026-12-15: відтворено наживо на `strapi/strapi#27762`: `POST /pulls/:id/review` без попереднього `GET` дав `approve`, 100 балів і «No diff
  was provided to review», тобто хибне схвалення, а не помилку. Після `GET /pulls/:id` той самий виклик отримав обидва файли. Не виправлено.

- **Blast із індексу: викликач без рядка `file_rank` мовчки зникає** · 2026-12-11 · confirmed
  `RepoIntelRepository.getResolvedCallers` робить inner join на `file_rank`, тож посіяний в it-тесті індекс без rank для
  файла-викликача дає 0 викликачів без жодної помилки. Порядок сівби: `upsertIndexState` → `insertSymbols` →
  `insertReferences` → `replaceEdges` → `resolveReferences({ reset: false })` → `replaceFileRank` → `replaceFileFacts`.
  Доказ: `test/blast.it.test.ts` (хелпер сівби).

- **`file_facts` бере ендпоінти й з тестових файлів, тож blast приписує символу «ендпоінт» тесту** · 2026-12-11 · confirmed
  На `Donetello/pomrok#12` майже кожен символ має `POST /practice`: викликач — `server/game.test.ts`, де supertest робить
  `post('/practice')`, а `extractEndpoints` бачить це як маршрут. Справжній `server/api.ts` (3 маршрути) у викликачах не з'являється,
  бо змінені символи він не імпортує. Не виправлено (індексатор поза межами фічі); кандидат: пропускати `*.test.*`/`*.spec.*`
  у `file_facts` або позначати їх. Доказ: `curl /pulls/f5b4b90f-…/blast`, `select … from file_facts`.
  Update 2026-12-14: джерело шуму не лише тести. У `expressjs/express` читання налаштувань `app.get('etag fn')` і приклади
  в коментарях теж стають маршрутами: `lib/response.js` має 6 «ендпоінтів» (`GET json spaces`, …), і тур пише «Declares 6 routes».
  Кандидат: вимагати, щоб шлях маршруту починався з `/`. Не виправлено.
  Update 2026-12-14 (пізніше): налаштування й коментарі виправлено в `extractEndpoints` (`platform/code-extract.ts`): шлях — `/…`, `*…` або
  `${prefix}/…`, коментарі вирізаються до пошуку. `lib/response.js`: 6 → 0; на клонах 291 → 256, нових збігів немає. Маршрути з тестових
  файлів лишаються; `*.test.*`/`*.spec.*` для express не вистачить: його 26 таких файлів лежать у `test/*.js`. Старі рядки
  `file_facts` зникнуть лише після повної переіндексації. Вираз для рядків і коментарів писати з необов'язковим закривальним знаком:
  інакше незакриті `'\'\…` на 400 КБ розбиралися 35 с на event loop (тест «stays linear…» в `extract.test.ts`).

- **`filesIndexed` і статус `full` в index-state не кажуть, скільки файлів справді в індексі** · 2026-12-14 · confirmed (читанням коду)
  (1) Часткове оновлення додає повторно розібрані файли до старого числа, тож лічильник росте з кожним resync
  (`pipeline/incremental.ts`, `newFilesIndexed`). (2) Понад 5 000 файлів індекс бере перші за алфавітом, а статус лишається
  `full`; слід є лише в `stats.bounded` (`pipeline/walk.ts`, `full.ts`). Що робити: покриття рахувати за рядками `file_rank`
  проти дерева файлів, а не за лічильником чи статусом. Доказ: F-4 і AC-21 у `specs/2026-12-14-onboarding-generator/spec.md`.
  Update 2026-12-14: підтверджено наживо на `strapi/strapi`: статус `full`, у `file_rank` рівно 5 000 рядків, а файлів коду 6 307;
  теки `packages/utils`, `packages/providers`, `templates/`, `tests-next/` до індексу не потрапили.

- **У монорепо граф імпортів майже не бачить зв'язків між пакетами** · 2026-12-14 · confirmed
  На `strapi/strapi` між різними пакетами є 26 рядків `file_edges`, хоча `from '@strapi/…'` пишуть 2 003 файли в `packages/`.
  Імовірна причина: у клоні немає `node_modules`, тож імпорт за іменем workspace-пакета не розв'язується, а `adapters/depgraph`
  мовчки пропускає `couldNotResolve`. Наслідок: схема туру без стрілок, у порядку читання локальні утиліти замість ядра; blast
  теж не бачить викликачів з інших пакетів. Кандидат: зіставляти `name` із `package.json` пакетів з їхніми теками. Не виправлено.
  Update 2026-12-14 (пізніше): причину підтверджено, граф виправлено (`adapters/depgraph/workspace-packages.ts`: ім'я з `package.json` →
  вхід із `exports`/`main` → файл-джерело). `strapi`: ребер 8 187 → 9 237, між пакетами 29 → 1 072, жодного не втрачено; нагорі рангу
  `core/utils`, `core/admin`, `core/core`. Був і другий шлях втрати: ім'я, яке є в `server/node_modules` (напр. `zod`), розв'язувалося
  туди, бо клони лежать у `server/`, а `exclude: node_modules` прибирав таке ребро; `exclude` не повертати. `INDEXER_VERSION` = 3,
  бо Resync на тому самому коміті граф не перебудовує. `import type` ребра не дає, як і раніше.

- **Blast Radius не бачить викликачів через `index.ts` пакета, навіть коли ребро є** · 2026-12-14 · confirmed
  `resolveReferences` (`repo-intel/repository.ts`) шукає експортований символ прямо у файлі, куди веде ребро, а пакети віддають його через
  `export … from './x'`. На `strapi` 1 072 ребра між пакетами дали лише 35 пар «викликач → файл оголошення» (було 1). Друга перешкода:
  `export default` з ідентифікатором лишає `symbols.exported = false` (`core/utils/src/parse-type.ts`). Не виправлено; потрібен
  прохід крізь реекспорти.
  Update 2026-12-14 (пізніше): виправлено (`pipeline/reexports.ts`, `parseModule` в `astgrep`, `FileEdge.specifiers`, `INDEXER_VERSION` = 4, схема БД та
  сама). `strapi`: між пакетами `decl_file` 50 → 1 802, пар 35 → 963; усього 15 703 → 18 683. Одне старе посилання стало NULL: воно й було хибним
  (збіг імені). Кандидата крізь реекспорт приймати лише за справжнім імпортом імені у файлі: за самою назвою чужі `.find()` стали б викликачами.
  Не знаходить `const { ApplicationError } = errors` і перейменоване `import { x as y }`. Повний індекс не довший (103-105 с проти 107-109 с),
  часткове оновлення +10 с (44 → 53 с): імпорти незмінених файлів у БД не зберігаються, їх читаємо знову.
- **`@ast-grep/napi`: окремий `findAll` на кожен вид вузла в 3-4 рази дорожчий за один із `any`** · 2026-12-14 · confirmed
  5 000 файлів `strapi`: 6,9 с окремими запитами проти 2,0 с одним `{ rule: { any: [...] } }`, вузлів однаково (230 149); ще ~4 с коштує кожен
  повторний `parse` того самого файлу. Що робити: нові обходи писати через `any`, дерево брати з `treeOf` (тримає останнє). `parseReferences`
  досі шукає окремими запитами: кандидат на прискорення.

- **Рев'ю PR `strapi/strapi` вішало весь API назавжди: регулярка в `sanitizeLine`** · 2026-12-15 · confirmed, виправлено
  Перед промптом `getCallerSignatures` навіть із готовим індексом перечитує весь клон (`codeIndex.references`) для кожного зміненого символу. У
  `(?:\\.|(?!\1).)*` обидві гілки брали `\`, тож рядок із незакритою лапкою й 131 `\` (e-mail regex, 3 файли) перебирався експоненційно: 28 `\` — 7 с.
  Тепер `blankStrings` (`platform/code-extract.ts`) — один прохід; на 967 952 рядках клонів інший результат у 24 (багаторядкові шаблони з `` \` ``).
  Де саме зайнятий event loop, показує стек живого процесу: `process._debugProcess(pid)` + `Debugger.pause` через :9229. Тести — `extract.test.ts`.

- **Звичайне рев'ю не має дедлайну на тіло відповіді OpenRouter: прогін може лишитися `running` назавжди** · 2026-12-15 · confirmed
  `timeout: 90_000` SDK покриває лише заголовки, а `deadlineMs` `container.ts` передає тільки в `llmOnce`, не в `buildLlm`. Наживо: з'єднання відкрите
  10 хв, відповіді немає, API вільний; повтор пройшов за 2 хв. Обхід: `POST /runs/:id/cancel` і запустити знову. Кандидат: `deadlineMs` і для рев'ю.

- **Прикріплений документ змінює рев'ю, лише якщо це дозволяють роль агента й модель** · 2026-12-15 · confirmed
  Текст був у промпті щоразу, але General і Test Quality Reviewer дали 0 знахідок (їхні промпти просять лише дефекти), а агент «звіряй із правилами» на
  `deepseek-v4-flash` — теж 0 (83 токени відповіді). Той самий агент на `claude-haiku-5.5`: без документа 0, з документом 1 знахідка з назвою
  документа (`strapi/strapi#27762`, по одному прогону). Перш ніж шукати баг у Project Context, дивитися промпт агента й `raw_output` у трасі.

- **Стан фонової генерації: прапорець `running` з пам'яті читати ДО бази, а не після** · 2026-12-15 · confirmed, виправлено
  `state()` брифа й туру читав запис із БД, а `running.has()` — уже після `await`. Генерація, що завершилася між ними, давала відповідь «не генерується,
  результату немає, помилки немає»: сторінка до наступного опитування (5 с) показувала порожній стан, а `brief-routes.it.test.ts` раз упав у CI
  (`expected null to match object`). Локально не ловиться повторами: потрібен тест із підміною `read`. Тести — `brief-service.test.ts`,
  `onboarding-tour-service.test.ts` («a generation that ends while the state is read»).

- **`agents.version` не змінюється від зміни скілів агента** · 2026-12-19 · confirmed (читанням коду)
  Версія зростає лише від зміни полів конфігу (prompt, model, strategy…). `setSkills` (`modules/agents/service.ts`,
  `repository.ts` → `setSkills`) лише перезаписує `agent_skills` без bump, а редагування тексту скіла збільшує тільки
  `skills.version`. Знімок в `agent_versions` зберігає id скілів без їхніх версій. Наслідок: «v7» не ідентифікує
  конфігурацію, якщо змінювали скіли. Для Eval Pipeline (SPEC-04) власник свідомо обрав лише `agent.version` — це
  записано обмеженням у спеці, тож дві конфігурації, що різняться лише скілами, виглядають як одна версія.

- **Знахідки, відкинуті grounding gate, ніде не зберігаються** · 2026-12-19 · confirmed (читанням коду)
  `reviewer-core/src/grounding.ts` (`groundFindings`) викидає знахідки поза файлами/hunk'ами diff, а `run-executor.ts`
  пише в `agent_runs.grounding` лише рядок `"N/M passed"`. Порахувати чи показати невалідні citations з бази неможливо:
  фіча, якій вони потрібні (eval «invalid citations»), мусить брати їх з результату `reviewPullRequest` у момент прогону.
  Update 2026-12-22 (читанням коду, SPEC-05): уточнено — структурованих даних справді немає, але назва й причина кожної
  відкинутої знахідки є текстом у журналі трейсу (`grounding dropped "<title>": <reason>`, `reviewer-core/src/review/run.ts:263-266`
  → `run_traces.trace.log`). Щоб пояснити рішення gate людині, досить View trace; рахувати чи фільтрувати з цього не варто.

## Tool & Library Notes
- **8 серверних unit-тестів падають на Windows ще до будь-яких змін** · 2026-11-22 · confirmed
  `test/indexer-pipeline.test.ts` (6) і `test/git-adapter-safety.test.ts` (2): очікують `/tmp/…` і `\n`, а отримують `D:\tmp\…` і `\r\n`
  (шляхи та CRLF на Windows). Не плутати з регресіями: базова лінія `pnpm exec vitest run` — «8 failed | 196 passed» (204),
  зафіксовано до й після фічі Cost. Доказ: вивід `vitest` до змін у `server/`.
  Update 2026-12-07: ті самі 8 падінь; базова лінія тепер «8 failed | 206 passed» (214) після тестів на скасування,
  RunBus, конверт помилок і `isCliEntry`.
  Update 2026-12-07 (етап 2): ті самі 8 падінь; базова лінія «8 failed | 264 passed» (272, 39 файлів).
  Update 2026-12-07 (етап 3): ті самі 8 падінь; «8 failed | 273 passed» (281, 41 файл).
  Update 2026-12-08 (Conventions Extractor): ті самі 8 падінь; «8 failed | 453 passed» (461, 53 файли), skipped немає.
  Update 2026-12-08 (фікс зависання resync): ті самі 8 падінь; 463 тести, 54 файли (+`dev-script-stdin.test.ts`).
  Update 2026-12-08 (фікс ребер depgraph): ті самі 8 падінь; 465 тестів, 55 файлів (+`depgraph-paths.test.ts`), без skip.
  Update 2026-12-08 (імпорт скіла за URL): ті самі 8 падінь; 495 тестів, 57 файлів, без skip.
  Update 2026-12-10 (логування складання промпта): лише hermetic (`--exclude '**/*.it.test.ts'`) — ті самі 8 падінь,
  «8 failed | 436 passed» (444, 43 файли); `vitest run reviews --no-file-parallelism` — 6 файлів / 50 тестів, 0 skipped.
  Update 2026-12-10 (Smart Diff): hermetic — ті самі 8 падінь, «8 failed | 488 passed» (496, 45 файлів).
  Update 2026-12-11 (M4, `GET /runs/:id/result`): hermetic — ті самі 8 падінь (`indexer-pipeline` ×6, `git-adapter-safety`
  ×2), «8 failed | 499 passed» (46 файлів); `run-result.it.test.ts` — 7 passed, 0 skipped.

- **Повний `vitest run` може показати інтеграційні файли як skipped («Docker not available») при живому Docker** · 2026-12-07 · suspected
  Один повний прогін пропустив 12 `*.it.test.ts`; окремо ті самі файли пройшли. Гіпотеза: 5-секундна перевірка `docker info`
  у `test/helpers/pg.ts` не встигає під паралельним навантаженням. Дивитись на кількість skipped, а не лише на падіння;
  у CI це закриває `REQUIRE_DOCKER=1`.
  Update 2026-12-08: повторилось у M3 Skills Lab — повний `pnpm test` дав «10 skipped» файлів (усі `*.it.test.ts`) при
  живому Docker; окремий прогін `pnpm vitest run $(ls test/*.it.test.ts)` — 17 файлів / 98 тестів зелені. Після повного
  прогону завжди перезапускати `*.it` окремо, якщо skipped > 1.
  Update 2026-12-08: знову 14 skipped файлів у повному прогоні; окремо 18 файлів / 108 тестів зелені.
  Update 2026-12-10 (Intent Layer): окремий прогін теж не гарантія — `pnpm exec vitest run .it.test` дав «2 passed | 17 skipped»
  (паралельно стартував ще один `docker run`). Надійно: `pnpm exec vitest run .it.test --no-file-parallelism` —
  19 файлів / 119 тестів, 0 skipped, ~2 хв.
  Update 2026-12-10 (Smart Diff): підтверджено — `pnpm exec vitest run .it.test --no-file-parallelism` дав 20 файлів /
  122 тести, 0 skipped, 217 с (паралельно жив dev-API на :3001 і dev-Postgres — не заважали).
  Update 2026-12-22: гіпотезу про 5 с підтверджує замір: під навантаженням `docker info` тривав 4-6 с, у спокої 0,4-0,7 с.
  З `REQUIRE_DOCKER=1` і двома workers — 43 файли, 0 skipped.
  Update 2026-12-23: розв'язано, `confirmed`. У CI це вже не skipped, а червоний job: 3 з 43 файлів упали з «no Docker daemon is reachable»
  на коміті, де змінено лише документи. `docker`, штучно сповільнений до 7 с, дає на старому коді ту саму помилку рівно за 5 с. Ліміт у
  `test/helpers/pg.ts` піднято до 60 с (недоступний daemon відповідає за ~0,3 с, тож чекати не доводиться), причину додано в `cause`.
  Після правки 43 файли / 272 тести з 4 workers. Доказ: Actions run 51297964308.

- **SDK зовнішніх сервісів мають власні повтори, які множаться з нашим `withRetry`** · 2026-12-07 · confirmed
  Один збійний виклик давав 7 запитів до GitHub (плагін retry в пакеті `octokit`) і 12 до OpenAI/Anthropic (`maxRetries` SDK),
  включно з неідемпотентними POST. Адаптери створюють клієнти з вимкненими повторами (`retry: { enabled: false }`,
  `maxRetries: 0`); записи в GitHub надсилаються рівно раз. Octokit віддає обрив з'єднання як статус 500, тож «повтор на 5xx»
  охоплює й обриви. Доказ: `test/external-calls.test.ts` (справжні SDK проти підставного `fetch` через опцію конструктора).

- **Ліміт запитів на маршруті не діє в тестах: плагін rate limit не реєструється при `NODE_ENV=test`** · 2026-12-19 · confirmed
  Тож `config: { rateLimit }` на маршруті тести не бачать, і перевірка «перебір дає 429» без зусиль не впаде. Щоб перевірити ліміт,
  збирати застосунок із `NODE_ENV=development` (як `test/brief-routes.test.ts`). Тіло, що не проходить валідацію, дає 422 вже після
  хука ліміту й до обробника, тож база не потрібна. Доказ: `app.ts:149`, `test/eval-runs-rate-limit.test.ts`.

- **`fastify-type-provider-zod`: POST без тіла не проходить `schema.default({})`** · 2026-12-07 · confirmed
  Працює `z.preprocess(b => b ?? {}, Schema)` (`modules/reviews/schemas.ts`). Доказ: `test/boundary-validation.it.test.ts`.

- **Перевірка вживу без dev-бази: окремий Postgres + окремі порти** · 2026-12-07 · confirmed
  `./scripts/e2e.sh` тут не запустився (немає `agent-browser`, порт 5433 зайнятий). Спрацювало вручну:
  `docker run -d --name <тимчасова> -p 127.0.0.1:5544:5432 pgvector/pgvector:pg16`, далі з `DATABASE_URL` на :5544 —
  `pnpm db:migrate`, `pnpm db:seed`, `API_PORT=3111 WEB_PORT=3110 pnpm exec tsx src/server.ts` і в `client`
  `NEXT_PUBLIC_API_BASE=http://localhost:3111 pnpm exec next dev -p 3110`. Dev-стек на 3000/3001/5432 не зачіпається.
  Наприкінці: зупинити процеси за портами й `docker rm -f` тимчасового контейнера.
  Update 2026-12-10 (Intent Layer): якщо dev-стек не запущено, окремі порти не потрібні — досить `DATABASE_URL` у середовищі
  процесу (`dotenv` не перезаписує вже задану змінну, тож `.env` з :5432 не заважає). Перевірка, що API справді на
  тимчасовій базі: `select count(*) from pg_stat_activity` у тимчасовому контейнері. Seed PR `acme/payments-api#482`
  годиться для `POST /pulls/:id/intent` зі справжньою моделлю (~$0.0001 за виклик), але не для читання документів (клону немає).
  Update 2026-12-14 (Project Context): коли `next dev` власника працює, другий клієнт запускати з копії теки (спільна `.next`).
  Копію класти на той самий диск, у gitignored `server/clones/<тимчасова>`, з junction на `node_modules`: з іншого диска webpack
  падає на шляхах. API без витрат — скрипт із `buildApp({ overrides })` (мок LLM, GitHub, секретів), а клон із локальним bare
  `origin` дає справжній Re-index і зміну гілки за замовчуванням без GitHub. Прибирати: спершу junction, потім копію.
  Update 2026-12-22 (Export to CI): підтверджено в `git worktree`. Ще одна причина для окремої бази: міграції гілки, які після merge
  сусідньої гілки доведеться перегенерувати, не потрапляють у dev-базу.

- **`pnpm db:generate` без терміналу падає з «Interactive prompts require a TTY», якщо таблиця і втрачає, і отримує колонки** · 2026-12-22 · confirmed
  drizzle-kit питає, чи це перейменування, а агент відповісти не може. Що робити: згенерувати двома кроками, спершу видалення колонок,
  потім додавання (дві міграції). Доказ: `0021_glossy_sabra.sql` і `0022_omniscient_edwin_jarvis.sql` (`ci_runs`).
  Update 2026-12-23: при мержі в `Module-L07` їх так само перегенеровано у два кроки поверх `0021_friendly_captain_flint` сусідньої
  гілки: тепер це `0022_sudden_warlock.sql` і `0023_thick_goblin_queen.sql`, SQL байт-у-байт той самий, а час у journal новіший за
  `0021`, тож база з уже застосованою `0021` їх не пропустить (перевірено на копії dev-бази).

- **Octokit: `POST /graphql` іде через throttling як «запис» — повтори GraphQL-читань тривають секундами** · 2026-12-10 · suspected
  Тест із 500-ю відповіддю на GraphQL-запит (`closingIssuesReferences`) тривав ~4 с проти ~0,5 с для REST у
  `test/external-calls.test.ts`, хоча `withRetry` налаштовано на швидкий backoff. Імовірна причина: плагін throttling
  рахує будь-який POST записом і розносить їх приблизно на 1 с. Перший запит іде одразу. Тестам GraphQL-адаптера ставити
  довший тайм-аут (у `test/github-closing-issues.test.ts` — 20 с). Не перевірено читанням коду плагіна.

- **Rate limit GitHub має виглядати в нас як тайм-аут 30 с, а не як 403/429** · 2026-12-13 · suspected
  Типовий `onRateLimit` в `octokit` 4.x на першій спробі повертає `true`, тож плагін throttling чекає скидання ліміту
  (до години), а наш `DEFAULT_TIMEOUT_MS` (`adapters/github/octokit.ts:21`) обриває запит раніше. Шукаючи причину «timed
  out», перевіряй квоту токена; щоб показати ліміт користувачу, треба передати власні обробники throttling. Доказ:
  `node_modules/octokit/dist-bundle/index.js:27-35`; наживо не відтворювалося.
- **`last_polled_at` («synced … ago») не означає, що список PR синхронізовано** · 2026-12-13 · confirmed
  Поле оновлюють клонування (`modules/repos/repository.ts:76`) і `POST /repos/:id/poll`, якого клієнт не викликає: Refresh
  іде на `/repos/:id/refresh` (`client/src/lib/hooks/core.ts:86`). `GET /repos/:id/pulls` його не змінює, а збій GitHub ковтає.

- **Невдалий `resync` клієнт не відрізнить від довгого, а `updatedAt` в index-state — не час синхронізації** · 2026-12-13 · confirmed
  Якщо `git.sync` впав, `resyncRepo` повертає `degraded` / `sync_failed:…`, обробник job'а цей результат відкидає, а рядок
  `repo_index_state` не змінюється: клієнт, що чекає на рух `updatedAt`, чекає до тайм-ауту. Навпаки, `updatedAt` рухає і
  `refresh` при незмінному sha, хоча файли клону не оновлювались. Що робити: свіжість документів чи коду показувати за
  комітом клону, а для явної помилки синхронізації потрібен новий стан. Доказ: `repo-intel/service.ts` (`resyncRepo`,
  `registerIndexJobHandlers`), `pipeline/incremental.ts` (крок 2, `touchIndexState`); SPEC-01, Q-15 і EC-8.

- **`pnpm dev` (`node --watch`) перезапускає API посеред індексації великого репо, і індекс не з'являється ніколи** · 2026-12-14 · confirmed (причина не з'ясована)
  Симптом: `index-state` лишається `no_data`, у `jobs` — `Interrupted: the server stopped before this job finished`, у виводі —
  `Restarting 'src/server.ts'`, хоча файли в `src/` не змінювалися. На `strapi/strapi` 2 з 2 спроб обірвалися через 41 і 66 с; без
  watch той самий resync пройшов за 80 с. Обхід: з `server/` запустити `node --import tsx src/server.ts`, тоді Resync.
  Наступний крок: дізнатися, який файл будить watcher (Node 24.14.1, Windows; `clones/` лежить усередині `server/`).
  Update 2026-12-14 (пізніше): причину знайдено й виправлено, `clones/` ні до чого. `node --watch` рестартує на будь-яку подію
  файлу, а libuv на Windows підписується і на час останнього доступу. NTFS оновлює його при першому читанні приблизно за годину,
  тож досить *прочитати* давно не чіпаний модуль: індексатор ліниво імпортує `dependency-cruiser`. `mtime` при цьому не міняється.
  Фікс: `"dev": "node scripts/dev-watch.mjs …"` (подія — лише привід порівняти розмір і `mtime`). Регресія:
  `test/dev-script-restart.test.ts`. Доказ на `strapi/strapi` зі штучно старим часом доступу: старий скрипт — `Interrupted`, новий
  — `full` за 113 с, без watcher'а — теж 113 с. Не повертати `node --watch`; правка в `node_modules` тепер API не перезапускає.

- **Індексація `strapi/strapi` стоїть на межі ліміту job'а 120 с** · 2026-12-14 · confirmed
  Той самий закомічений код: 80, 113 і 113 с, а раз — `Operation timed out after 120000ms` і порожній `file_rank` (свіжий клон,
  без іншого навантаження). Ліміт — `timeoutMs` за замовчуванням у `platform/jobs.ts`, спільний для всіх job'ів. Що робити: на
  репо від ~6 тис. файлів одна невдача ще не баг, повторити Resync; надійно — окремий ліміт для `repo-intel-index`.
  Update 2026-12-14 (workspace-ребра): один прогін нічого не доводить, порівнювати почергово в одному процесному оточенні. Три пари
  `indexRepo`: старий граф 92-98 с, новий 86-93 с; розбір і запис символів ~53 с, граф ~36 с, решта ~3 с. Ще один прогін дав 109 с.
  Update 2026-12-14 (ліміт job'а): виправлено. `JobRunner.register(kind, handler, { timeoutMs })`; index, refresh і resync мають 10 хв (refresh
  і resync теж переходять до повного індексу), решта — 120 с. 3 з 3 прогонів на новій БД і новому клоні: `full`, 89-98 с. Принаймні
  частину розкиду давав план запиту `resolveReferences` (запис нижче). Клієнт і далі чекає Resync 120 с (`RESYNC_POLL_LIMIT_MS`).

- **Запит одразу після масової вставки: Postgres ще без статистики, і самоз'єднання CTE стає квадратичним** · 2026-12-14 · confirmed
  `resolveReferences` на `strapi` тривав 18 с у прогоні на порожній БД; на тих самих даних 28,9 с без статистики і 0,5 с після `ANALYZE`
  (autovacuum ще не встиг, планувальник чекає 1 рядок замість 15 872). Що робити: у запитах індексатора групувати кандидатів один раз, без
  самоз'єднання; міряти на новій БД, бо на вже проіндексованій статистика є і проблеми не видно. Доказ: `EXPLAIN ANALYZE`,
  `test/repo-intel-resolve-references.it.test.ts` (вимикає autovacuum; старий запит 15 с, межа 5 с).

- **`cruise` синхронний: граф імпортів будує worker thread, бо на головному потоці він зупиняв увесь API** · 2026-12-14 · confirmed, виправлено
  `strapi`, 5 000 файлів: найдовша пауза event loop 40,7 і 26,5 с → під час графа до 49 мс, ребра ті самі (9 237, порядок теж).
  `adapters/depgraph`: `index.ts` запускає `worker.ts` → `build-edges.ts` (NUL-байт тепер там). Воркеру з `.ts` завантажувач `tsx` треба
  назвати явно в `execArgv`: у vitest батьківський процес його не має. Під tsx старт воркера додає ~1 с до кожної побудови. Будь-яка
  аварія воркера = `[]`, тож при `edgesWritten: 0` спершу запустити `buildEdges` з `build-edges.ts` напряму: він кидає справжню помилку.
  Найдовша пауза індексації тепер — рендер repo-map (`getRepoMapCandidates` → `renderRepoMap`, 1,4-2,0 с), розбір — до 0,7 с.
  Регресія: `test/depgraph-event-loop.test.ts`.

## Recurring Errors & Fixes
_Повторювані помилки + фікс._

## Session Notes
_Датовані підсумки сесій (`### YYYY-MM-DD`)._

## Open Questions
_Що лишилось нез'ясованим (з датою й наступним кроком)._

- **`runFullIndex` ставить усі файли в чергу одразу, тож м'який бюджет часу бачить лише момент постановки** · 2026-12-07 · open
  `void parseQ.add` у синхронному циклі: перевірка в зовнішньому циклі ніколи не спрацьовує під час розбору (перевірку
  скасування через це винесено всередину задачі). Наступний крок: тестом підтвердити, що бюджет не обмежує довгий розбір,
  і перенести перевірку бюджету всередину задачі так само.
  Update 2026-12-14: підтверджено разовою пробою: 60 файлів по 5 с на підробленому годиннику (300 с проти бюджету 110 с) дали `full`.
  Перевірку свідомо не перенесено: з нею велике репо отримало б `partial` без рангу, а Resync на тому самому коміті його не добудував би
  (`sha_unchanged`). Від завислого прогону захищає ліміт job'а. Вмикати бюджет лише разом із добудовою `partial`.

- **`reviews.it.test.ts` «runs a review: map-reduce + grounding…» одного разу впав у повному прогоні** · 2026-12-07 · open
  1 падіння на 5 повних прогонів `pnpm exec vitest run`; окремо файл пройшов 3 з 3, наступні два повні прогони чисті.
  Текст помилки не збережено. Гіпотеза (не перевірена): `waitForPrRuns` має тайм-аут 10 с, а паралельно стартують
  кілька Testcontainers. Наступний крок: при повторі зберегти вивід і подивитися, чи це тайм-аут очікування запуску.
  Update 2026-12-10 (Intent Layer): друга гіпотеза (на цьому тесті не доведена). У новому `reviews-intent.it.test.ts`
  читання `/runs/:id/trace` одразу після `waitForPrRuns` один раз дало 404: рядок запуску стає `done` у транзакції рев'ю,
  а траса зберігається після неї. Там це закрито опитуванням (`traceOf`); якщо цей тест упаде знову — перевірити, чи не 404 траси.

- **API (`pnpm dev` під preview) повністю зависає на `POST /repos/:id/resync`, хоча той самий індексатор окремо працює** · 2026-12-08 · confirmed, виправлено
  Симптом: після `resync` процес не відповідає на жоден запит, CPU стоїть (~4 с), дочірніх процесів немає; у БД з'явилися
  `file_facts`, але `file_rank` порожній → зупинка між `patchFileFacts` і `replaceFileRank` (walk → depcruise → edges).
  Відтворено двічі на `Donetello/pomrok` (40 файлів, Next-tsconfig з `plugins: next`). Той самий `runIncremental` зі
  справжнім `Container` у окремому `tsx`-скрипті — 1,1 с, 21 файл; `DepCruiseGraph.buildEdges` окремо — 0,6 с.
  Гіпотези (не перевірені): синхронне блокування в pino-pretty transport/stdout-пайпі або в завантаженні модулів
  dependency-cruiser під `tsx watch`. Обхід: зупинити API, проіндексувати скриптом, перезапустити.
  Наступний крок: запустити API з `LOG_LEVEL=silent` і без pino-pretty та повторити resync; якщо не зависає — справа в логуванні.
  Update 2026-12-08: причина — `tsx watch` + stdin-пайп на Windows. Логування ні до чого (з `LOG_LEVEL=silent` зависало так само).
  `tsx watch` завжди читає свій stdin (Return = перезапуск), а дочірній процес сервера успадковує той самий пайп. На Windows
  синхронне читання, що чекає на цьому пайпі, блокує дочірній процес, щойно той ініціалізує `process.stdin`. API stdin не
  читає, але перший ESM-`import … from 'node:process'` будує фасад модуля, читаючи всі геттери `process`, зокрема `stdin`.
  Так робить `dependency-cruiser/src/extract/gather-initial-sources.mjs`, який підвантажується ліниво при першому
  `buildEdges` → головний потік стоїть у нативному виклику (inspector навіть не підключається через `_debugProcess`).
  Без пайпа (stdin = файл чи `/dev/null`, окремий скрипт, `tsx` без `watch`, звичайний `node`) не зависає.
  Тому скрипт і з `pnpm dev > log` працював, а з `sleep 99999 | pnpm dev` чи під preview зависав щоразу.
  Доказ: стек із обгорнутого геттера `process.stdin` (`BuiltinModule.syncExports` ← `getESMFacade`); мінімальний
  дочірній процес з `await import('node:process')` під `tsx watch` зависав 3 з 3 запусків, під `node --watch --import tsx` — 0 з 2.
  Фікс: `"dev": "node --watch --import tsx src/server.ts"` (вбудований watcher Node не читає stdin; перезапуск на зміну
  файлу в `src/` перевірено). Регресія: `test/dev-script-stdin.test.ts` запускає справжній `dev`-скрипт із відкритим
  stdin. Зі старим скриптом він падає через 20 с, з новим проходить за ~1 с. Під preview resync тепер завершується за 1,7 с.
  Не повертати `tsx watch` у скрипти, які запускаються з відкритим stdin-пайпом.
  Побічно: під час відтворення на :3001 жили кілька старих `tsx watch` (один ще з 2026-12-07). Кожен перезапускав сервер
  при зміні файлу й перехоплював порт. Перед перевіркою дивитися, чий процес слухає порт.
  Update 2026-12-08: старий `tsx watch` на :3001 не підхопив новий маршрут (`404 Route POST … not found`), хоча
  `routes.ts` змінився вже після старту дочірнього процесу. `touch src/server.ts` змусив його перезапуститися. Перш ніж
  перевіряти новий маршрут на чужому сервері, звір час старту дочірнього процесу з часом зміни файла.

- **Живий resync пише `edgesWritten: 0`, хоча `cruise` на тому ж клоні повертає ребра** · 2026-12-08 · confirmed, виправлено
  `cruise` віддає шляхи відносно cwd з `/` (`clones/Donetello/pomrok/app/page.tsx`), а `toRel` у `adapters/depgraph`
  повертає `relative(root, …)`. На Windows це `app\page.tsx`, а `fileSet` з `walkClone` містить `app/page.tsx`,
  тож кожне ребро відкидається. Наслідок: `file_rank` рахується на пласкому графі. Наступний крок: тест `buildEdges` на
  Windows-шляхах і нормалізація `toRel` до POSIX.
  Update 2026-12-08: здогадка була неповна; `DepCruiseGraph.buildEdges` повертав `[]` для БУДЬ-ЯКОГО репо на будь-якій ОС
  (у `file_edges` не було жодного рядка). Три причини, кожна сама по собі губить ребра:
  1) dependency-cruiser 17 перевіряє кожен вхід як `statSync(join(baseDir ?? cwd, вхід))`, тож абсолютні шляхи, які
  передавав адаптер, давали ENOENT, а catch-all адаптера тихо перетворював це на «ребер нема»;
  2) `toRel` не нормалізував `\` → `/` (та сама здогадка вище);
  3) `options.tsConfig.fileName` не вмикає аліаси (`@/…` → `couldNotResolve`): розпарсений tsconfig треба передати
  4-м аргументом `cruise(..., {}, { tsConfig: extractTSConfig(path) })`, як робить CLI depcruise.
  Фікс: репо-відносні входи + `baseDir: root`, POSIX у `toRel`, розпарсений tsconfig. Регресія:
  `test/depgraph-paths.test.ts` (підтека + tsconfig-аліас; обидва падали на старому коді). Повний індекс pomrok:
  23 ребра на 21 файл (було 0). Урок: catch-all `return []` в адаптері ховає поломки; при `edgesWritten: 0` спершу
  дивитися, чи `cruise` взагалі не кинув. У файлі адаптера є навмисний NUL-байт (роздільник ключа `seen`), тому Edit/Write
  його відхиляють — правити скриптом, що зберігає байти.
  Update 2026-12-14: файл із NUL-байтом тепер `adapters/depgraph/build-edges.ts`; `index.ts` — звичайний текст.
  Update 2026-12-14 (реекспорти): NUL-байта більше немає ніде: ключ ребра в `build-edges.ts` тепер `JSON.stringify([from, to])`.
