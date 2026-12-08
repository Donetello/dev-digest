# Специфікація: Skills Lab (скіли агентів)

Статус: специфікація **затверджена** (2026-12-07, разом із рішеннями §10), звірена з оновленими скрінами Config і Preview (2026-12-08). M1–M3 реалізовано (гілка `Module-L02`); правки від 2026-12-08 (§11) ще не реалізовано · Лаба: L02 «Skills»
Джерело дизайну: 5 скріншотів від користувача (2026-12-07): Config, Preview, Stats, Versions, панель «Search community skills»; оновлені Config і Preview (2026-12-08). UI-контракт по екранах — [ui.md](ui.md).
Що змінилось відносно попередньої версії — §11.

## 1. Мета
Дати команді керувати **скілами** — markdown-інструкціями, що додаються окремими блоками в промпт агента-рев'юера: створювати, редагувати з версіями, імпортувати (файл / спільнота) з прев'ю, прив'язувати до агентів у потрібному порядку й бачити в трасі прогону, що саме потрапило в промпт.

## 2. Що вже є (виявлено в коді)
| Шар | Є | Немає |
|---|---|---|
| БД | `skills` (name унікальне в workspace, type, source, body, enabled, version), `skill_versions` (skill_id, version, body), `agent_skills` (order, enabled на лінку), `eval_cases.owner_kind='skill'` | колонки примітки до версії; атрибуції finding → skill; колонки `skills.vetted` (додано в M3: `boolean NOT NULL DEFAULT true`; імпорт пише `false`, перше ввімкнення ставить `true` назавжди; API віддає `needs_vetting = !vetted`) |
| Сервер | `agents/repository.ts`: `linkedSkills`, `skillCounts`, `existingSkillIds`, лінкування; `run-executor.loadSkillBlocks` + `helpers.activeSkills/formatSkillBlock` — увімкнені скіли йдуть у промпт окремими блоками `### Skill: …`, у лог пишеться «Skills: N of M loaded … (+T tokens)» | модуль `server/src/modules/skills/` порожній — **немає CRUD, імпорту, версій, статистики** |
| reviewer-core | `prompt.ts` збирає секцію `## Skills / rules`, `prompt_assembly.skills` потрапляє в трасу | — |
| Контракти | `Skill`, `SkillType`, `SkillSource`, `CommunitySkill`, `AgentSkillLink` у `contracts/knowledge.ts` | `SkillSource` без `imported_file` (у БД є) — розбіжність; немає контрактів версій, статистики, прев'ю імпорту |
| Клієнт | роути `/skills`, `/skills/new`, `/skills/[id]` (заглушки), `index.ts` компонентів без реалізації, `SkillTypeBadge`, `messages/en/skills.json` (частково під старий дизайн), `SkillsTab/helpers.moveItem`, `lib/estimate-tokens.ts`, `lib/file-to-base64.ts` | усі компоненти сторінки Skills, вкладка Skills в редакторі агента |
| Контент | `docs/skills/test-quality/{uncovered-branches,edge-cases,over-mocking,flaky-tests}.md` з frontmatter | агента Test Quality Reviewer |

## 3. Скоуп
**Входить:** сторінка Skills (майстер-деталь), вкладки Config / Preview / Stats / Versions, «Add Skill» (створити / імпорт файлу / спільнота), перемикачі enabled, вкладка Skills у редакторі агента, агент Test Quality Reviewer + 4 скіли, контрольний експеримент.
**Не входить (затверджені рішення, див. §10):** самі евали скілів — вкладка **Evals** показує порожній стан, а кнопка **Run on evals** виглядає активною, але лише відкриває цю вкладку (FR-8); Agents / Conventions / Eval Dashboard у сайдбарі — не чіпаємо; імпорт з URL — не робимо в цій лабі.

## 4. Функціональні вимоги

### 4.1 Зберігання і API (сервер, модуль `skills`, onion: routes → service → repository)
**FR-1. CRUD.** База — джерело правди. Ендпоінти (усі в межах workspace):
- `GET /skills` → `SkillListItem[]`: поля `Skill` + `agent_count` + `stats_summary` (`pull_rate`, `accept_rate` — `null`, поки немає даних, див. FR-14).
- `GET /skills/:id` → `Skill` + `agents: {id, name}[]` (хто використовує).
- `POST /skills` → створення (`source='manual'`, `version=1`, запис у `skill_versions` з приміткою «Initial version» або введеною).
- `PATCH /skills/:id` → зміна name / description / type / body / enabled.
- `DELETE /skills/:id` → видалення (лінки й версії каскадом); UI просить підтвердження з кількістю агентів, з яких скіл зникне.

**FR-2. Валідація.** `name`: `^[a-z0-9][a-z0-9-]*$`, ≤ 64, унікальна в workspace (409 → повідомлення біля поля). `description`: 1–300 символів. `type ∈ {rubric, convention, security, custom}`. `body`: непорожній, ≤ 20 000 символів.

**FR-3. Версії.** Зміна `body` (і тільки body) створює нову версію: `version+1`, рядок у `skill_versions` з `body`, `note` (нова nullable колонка, ≤ 120 символів), `created_at`. Зміна name/description/type/enabled версію **не** створює. Ендпоінти:
- `GET /skills/:id/versions` → `SkillVersion[]` (новіші першими: `version`, `note`, `created_at`, `is_current`).
- `GET /skills/:id/versions/:v` → з `body` (для Diff).
- `POST /skills/:id/versions/:v/restore` → **нова** версія `N+1` з body версії `v`, примітка «Restored from v{v}». Історія не переписується (траси й прогони посилаються на версію, яку оцінювали). Якщо body версії `v` збігається з поточним, нічого не змінюється (нова версія лише при зміні body).

**FR-4. Лічильники.** `agent_count` на скілі й кількість скілів на агенті рахуються з `agent_skills` запитом (`count … group by`), **окремо не зберігаються**.

**FR-5. Контракти** (обидві копії `vendor/shared`): `SkillSource` += `imported_file`; нові `SkillListItem`, `SkillDetail`, `SkillVersion`, `SkillStats`, `SkillImportPreview`, `CreateSkillInput`, `UpdateSkillInput`.

### 4.2 Сторінка Skills (див. [ui.md](ui.md) §1–2)
**FR-6. Майстер-деталь замість сітки.** Ліва колонка — заголовок «Skills», кнопка **Add Skill** (спліт: основна дія + меню), пошук (name / description / type, на клієнті), список карток. Права — деталь вибраного скіла з вкладками **Config · Preview · Evals · Stats · Versions**. Вибір у URL: `/skills/[id]?tab=config|preview|evals|stats|versions` (за замовчуванням `config`); `/skills` без id відкриває перший скіл або порожній стан.

**FR-7. Картка скіла.** Іконка (колір за type), назва (mono), перемикач enabled (зміна одразу через `PATCH`, оптимістично з відкатом при помилці), опис в 1 рядок з обрізанням, бейдж type, джерело (Manual / Extracted / Community / Imported), нижній рядок: `{n} agents · {pull}% pull · {accept}% accept` (accept — зелений; немає даних → «—»). Вимкнений скіл — приглушена картка. Вибрана — підсвічена рамка.

**FR-8. Шапка деталі.** Іконка, назва, бейдж type, бейдж версії `v{n}` (з іконкою коміту), кнопка **Run on evals** — звичайна активна кнопка, як на макеті; клік відкриває вкладку Evals (`?tab=evals`) з порожнім станом FR-15. Прогону евалів вона не запускає, доки евали скілів не з'являться (окрема лаба). На сторінці створення (`/skills/new`) кнопки немає.

### 4.3 Редактор (вкладка Config)
**FR-9. Форма.** Заголовок «Configuration» + бейдж версії, перемикач **Enabled** праворуч. Поля: **Name\***, **Description** (без підказки під полем, як на макеті; порада писати опис директивою лишається лише в плейсхолдері порожнього поля: «Use when …: flag …»), **Type** (select, значення моноширинним шрифтом), **Skill body\*** — редактор markdown з номерами рядків і підсвіткою заголовків (`#`, `##` — синім), у шапці редактора ім'я файлу `{name}.md`, бейдж **unsaved** при брудній формі (макет показує саме цей стан — форму з незбереженими змінами), лічильник `{n} tokens` (`estimate-tokens`).
**FR-10. Збереження.** Панель дій унизу форми (sticky): **Save** (активна лише при змінах) і **Discard**. Якщо змінено body — поле «Change note» (необов'язкове) перед збереженням. Пішли зі сторінки з незбереженим — `confirm`. Створення (`/skills/new`) — та сама форма, порожня, без вкладок Stats/Versions/Evals.

### 4.4 Preview
**FR-11.** «Rendered as the reviewing agent receives it.» — рендер markdown поточного (збереженого) body у картці; безпечний рендер (без raw HTML, посилання `rel="noopener noreferrer"`).

### 4.5 Versions
**FR-12.** «Version history» + лічильник, підзаголовок про відтворюваність евалів. Рядок: `v{n}`, примітка, дата `YYYY-MM-DD`; поточна — бейдж **Current**, решта — **Diff** (модалка: построковий diff версії проти поточної, додане/видалене кольором) і **Restore** (confirm → FR-3).

### 4.6 Stats
**FR-13.** Чотири плитки: **Used by** (`{n} agents`), **Pull frequency** (`%`), **Accept rate** (`%` + кільце), **Findings (30d)**. Нижче — «Agents using this skill» (список із посиланням **Open** → `/agents/[id]`) і «Findings by category» (пончик + легенда з **кількостями**, не грошима — у макеті `$52.00` вважаємо помилкою).

**FR-14. Звідки цифри.** Used by — з `agent_skills`. Решта потребує атрибуції знахідки до скіла:
- reviewer-core: у схему виводу finding додати необов'язкове `skill` (ім'я скіла з `### Skill:` блоку, яким керувалась знахідка); інструкція в промпті — вказувати його лише коли знахідка прямо спирається на скіл.
- БД: `findings.skill_id uuid null` (FK на `skills`, `on delete set null`), заповнюється в run-executor зіставленням імені серед завантажених скілів прогону.
- **Pull frequency** = частка завершених прогонів за 30 днів, у яких скіл був у промпті, де ≥ 1 знахідка атрибутована йому. **Accept rate** = accepted / (accepted + dismissed) серед атрибутованих. **Findings (30d)** і категорії — атрибутовані знахідки за 30 днів.
- Немає даних → «—» і підпис «No attributed findings yet».
`GET /skills/:id/stats` → `SkillStats`. Це окремий milestone (M5), щоб не блокувати основну лабу.

### 4.7 Evals
**FR-15.** Вкладка показує порожній стан «Evals for skills arrive in a later lab» (і список `eval_cases` з `owner_kind='skill'`, якщо вони є — лише читання). Run on evals веде сюди (FR-8).

### 4.8 Add Skill та імпорт
**FR-16. Меню.** Основна кнопка → `/skills/new` (Create). Меню: **Create skill**, **Import from file…**, **Search community skills…**.

**FR-17. Імпорт файлу.** Приймає `.md` або `.zip` (≤ 1 MB). Двофазно:
1. `POST /skills/import/preview` (base64) → `SkillImportPreview`: name, description, type (з YAML frontmatter; бракує name → з першого `#` заголовка; type → `custom`), body (без frontmatter), `warnings[]`, `ignored_files[]`. Для `.zip` — береться `SKILL.md` у корені або в одній теці першого рівня (або єдиний `.md` у корені); імена з `..`, абсолютні шляхи й `__MACOSX/` не обираються ніколи; **усі інші файли лише перелічуються в `ignored_files` і ніколи не розпаковуються на диск і не виконуються** (скрипти, бінарі тощо). Нічого не зберігається. Ліміти: файл ≤ 1 MB декодованого вмісту, обраний `.md` після розпакування ≤ 1 MB; маршрут має власний `bodyLimit: 1_500_000` (base64). Помилки — 422 `validation_error` з `details.reason` ∈ `ImportErrorReason` (`empty`, `too_large`, `unsupported_type`, `not_utf8`, `not_a_zip`, `unsupported_zip`, `encrypted`, `entry_too_large`, `no_markdown`, `ambiguous_markdown`), попередження — коди `SkillImportWarning`; клієнт перекладає обидва через `skills.json` (`importErrors.*`, `importPreview.warnings.*`).
2. Модалка прев'ю: редаговані name/description/type, рендер body, список проігнорованих файлів, банер довіри: «This skill's text will be inserted into your agents' prompts. Read it before saving — an imported skill is someone else's instructions.» Кнопки **Cancel** / **Save skill**.
3. `POST /skills` з `source='imported_file'` лише після підтвердження. Імпортований скіл зберігається **вимкненим**, картка має бейдж «needs vetting», поки користувач не ввімкне його вперше.

**FR-18. Спільнота (бокова панель).** «Search community skills · Import vetted skills from public repos»: пошук, чіпи-фільтри **All languages · TypeScript · security · performance**, картки: назва, опис, `repo`, мова, ★ зірки, **+ Import**. Джерело — статичний курований каталог у сервері (`GET /skills/community?q=&lang=&tag=`, `CommunitySkill` + `tags`, `body`), без звернень до GitHub. Import → той самий екран прев'ю (FR-17 п.2) → збереження з `source='community'`, вимкнено. Прев'ю спільноти будує клієнт із запису каталогу (`{ name, description: desc, type, body, warnings: [], ignored_files: [] }`), без серверного `/import/preview`.

**FR-19. Колізія імен.** Якщо name вже існує — у прев'ю помилка біля поля з пропозицією `{name}-2` (перше вільне `{name}-N`, обрізане до 64 символів). Перевірка — на клієнті за списком `useSkills` без урахування регістру; 409 від `POST /skills` (гонка) — запасний варіант, помилка там само біля поля.

### 4.9 Прив'язка до агента
**FR-20. Вкладка Skills у редакторі агента** (сторінка Agents і редактор уже є; додаємо лише вкладку). Список прив'язаних скілів у порядку `order`: ручка перетягування + кнопки ↑/↓ (доступність), назва, бейдж type, перемикач enabled **на лінку**, «Remove». Якщо сам скіл вимкнений — рядок приглушений з підписом «disabled on Skills page». Під списком — секція **Available skills**: ще не прив'язані скіли з фільтром і кнопкою **Link** (новий лінк додається в кінець, увімкнений). Під списком прив'язаних: пояснення порядку і сума токенів активних скілів. Зберігання — `POST /agents/:id/skills` з `{ links: {skill_id, enabled}[] }` (повний упорядкований список; позиція = `order`), одразу після кожної дії, з відкатом і toast при помилці.
**FR-21.** На картці агента — кількість скілів (FR-4).

### 4.10 Промпт і траса
**FR-22.** У промпт ідуть лише скіли, де `link.enabled && skill.enabled`, у порядку `order`, один блок на скіл (наявна поведінка `run-executor`). Траса прогону → секція збірки промпта показує блок `Skills / rules` з блоками скілів і кількістю доданих токенів; вимкнений скіл у блоці відсутній, але згаданий у лозі як пропущений.

## 5. Агент Test Quality Reviewer
- Сід/створення через UI: «Test Quality Reviewer — checks test quality: uncovered branches, missing corner cases, over-mocking, flaky tests.»
- Скіли: `uncovered-branches`, `edge-cases`, `over-mocking` — створити **вручну** через Create (вміст з `docs/skills/test-quality/`); `flaky-tests` — **імпортувати** файлом `docs/skills/test-quality/flaky-tests.md` через прев'ю.
- Прив'язати всі чотири, увімкнути.

## 6. Контрольний експеримент
PR (у тестовому репо) з новою функцією з розгалуженням і тестом лише на happy-path.
1. Test Quality Reviewer зі скілами вимкненими на лінках → очікувано: непокриту гілку / межовий випадок пропущено.
2. Ті ж скіли увімкнені → очікувано: знахідки про непокриту гілку і межовий випадок.
3. Відкрити трасу другого прогону → збірка промпта: блок скілів і `+N tokens`; у першому — блоку немає.
Результати (скриншоти трас) — у `specs/skills/experiment.md`.

## 7. Крайові випадки
| Випадок | Поведінка |
|---|---|
| Видалення скіла, прив'язаного до агентів | confirm із кількістю; лінки каскадом зникають |
| Вимкнення скіла глобально | зникає з промптів усіх агентів; лінки й порядок зберігаються |
| Restore старої версії | нова версія, не перезапис |
| Порожній список скілів | порожній стан з кнопкою Create; Import доступний із меню Add Skill у сайдбарі, який видно й при порожньому списку |
| `.zip` без `.md` або з кількома `.md` без `SKILL.md` | 422 з поясненням |
| frontmatter зламаний | прев'ю з warning, поля — порожні для ручного заповнення |
| Старі `findings` без `skill_id` | у статистику не входять |
| Body > 20 000 символів | помилка валідації, лічильник токенів червоний |

## 8. i18n
Тексти — у `client/messages/en/skills.json` (оновити під новий дизайн: прибрати `drawer.tabs.url` / `url.*`, додати `tabs.*`, `config.*`, `versions.*`, `stats.*`, `evals.*`, `importPreview.*`, `menu.create`) і `agents.json` (`skillsTab.*`).

## 9. Критерії готовності (перевірка наприкінці лаби)
- [ ] `pr-self-review` (Claude Code скіл) існує з вимкненим автовикликом; викликаний вручну — підтягнув і фронтові, і бекендні скіли.
- [ ] Скіл створюється й редагується в UI; зміна body створює версію; Diff і Restore працюють.
- [ ] Картка скіла показує кількість агентів, картка агента — кількість скілів (обидва з `agent_skills`).
- [ ] Test Quality Reviewer має 4 прив'язані скіли; порядок змінюється й зберігається.
- [ ] Увімкнений скіл видно в трасі окремим блоком із токенами, вимкнений — ні.
- [ ] Імпорт пройшов через прев'ю; файли архіву, крім markdown, не розпаковувались і не запускались (тест на це є).
- [ ] Контрольний експеримент відтворюється.
- [ ] Тести: сервер (сервіс версій, парсер імпорту, zip-фільтр, валідація), клієнт (форма, reorder, прев'ю імпорту).

## 10. Рішення (затверджені користувачем 2026-12-07)
1. **Evals / Run on evals** — у UI є, евалів немає (окрема лаба). Оновлено 2026-12-08 за скрінами: кнопка Run on evals активна й відкриває вкладку Evals з порожнім станом (FR-8), а не `disabled`.
2. **Stats** — через атрибуцію `finding.skill` (FR-14), окремим milestone M5; до того — тільки Used by + «—».
3. **Каталог спільноти** — статичний JSON у сервері, без GitHub API.
4. **Імпорт з URL** — прибрано (немає в макеті, ризик SSRF).
5. **Імпортовані скіли** зберігаються вимкненими.
6. **Пончик категорій** — кількості, не `$`.

## 11. Зміни відносно попередньої версії специфікації
- Сітка карток + бокове прев'ю → **майстер-деталь** з вкладками; Preview тепер вкладка.
- Додано: **версії** з приміткою, Diff, Restore; **Stats**; вкладка **Evals** (заглушка); **Search community skills**; перемикач Enabled у Config; лічильник токенів і бейдж unsaved у редакторі; на картці — pull/accept.
- Add Skill став спліт-кнопкою з трьома діями замість «створити / імпортувати».

**2026-12-08 — звірка з оновленими скрінами Config і Preview** (каркас, картки, вкладки й Preview — без змін):
- Config: прибрано підказку під Description (порада — лише в плейсхолдері); у редакторі body заголовки markdown підсвічуються синім; значення Type — моноширинним шрифтом (FR-9).
- Шапка: Run on evals — активна кнопка, що відкриває вкладку Evals, а не `disabled` з підказкою (FR-8, FR-15, §10.1).
- Бейдж `unsaved` лишається лише для форми з незбереженими змінами: макет показує саме такий стан.
- Для реалізації: прибрати `config.descriptionHint` і `detail.runOnEvalsHint` з `skills.json` і коду, зробити кнопку посиланням на `?tab=evals`, додати підсвітку заголовків (це закриває відкладене зауваження M1 «body editor has no markdown heading highlight»).

## 12. Milestones
| M | Що | Залежить від |
|---|---|---|
| M1 | Модуль `skills` (CRUD, версії з note, контракти), сторінка майстер-деталь: список, Config, Preview, Versions | — |
| M2 | Вкладка Skills в редакторі агента, лічильники, перевірка блоку в трасі | M1 |
| M3 | Імпорт файлу з прев'ю + панель спільноти | M1 |
| M4 | Test Quality Reviewer + 4 скіли + контрольний експеримент | M2, M3 |
| M5 | Атрибуція знахідок і вкладка Stats | M2 |
