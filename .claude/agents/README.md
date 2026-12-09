# Agents

Субагенти Claude Code для цього репозиторію. Кожен файл `<name>.md` у цій папці — один агент: frontmatter задає модель
і інструменти, тіло — його правила. Цей README — карта набору: хто за що відповідає, що кому дозволено, що агент приймає
і що віддає. Повні правила тут не повторюються — вони у файлах агентів.

## Набір

| Агент | Модель | Відповідає за | Не робить |
|---|---|---|---|
| [researcher](researcher.md) | `sonnet` | Відповідь на одне дослідницьке питання з доказами: по репозиторію (де що лежить, як працює потік, хто кого викликає) або зовнішнє (документація, версії, сумісність, порівняння варіантів) | Не змінює файли, не пропонує виправлення як зроблене, не делегує |
| [planner](planner.md) | `opus` | Development Plan для однієї фічі чи зміни: задачі в порядку залежностей, skills для кожного файлу, обмеження проєкту, команди перевірки | Не пише код, тести чи специфікації; не вирішує, що має робити продукт |
| [implementer](implementer.md) | `sonnet` | Виконання готового плану задача за задачею, запуск наявних перевірок, звіт із доказами | Не проєктує і не пише план; не комітить і не відкриває PR; не робить рев'ю архітектури та безпеки |

## Як вони з'єднані

```text
researcher ──звіт──▶ основна сесія ──завдання──▶ planner ──specs/<feature>/plan.md──▶ implementer ──звіт──▶ рев'ю ──▶ власник комітить
(за потреби)
```

- Агенти не викликають один одного (`Agent` заборонено всім трьом): артефакти між ними передає основна сесія.
- Кожен стартує з порожнім контекстом і бачить лише своє завдання та `CLAUDE.md`. Тому план мусить містити все, що
  потрібно implementer'у, а звіт — усе, що потрібно наступному читачеві.
- Рев'ю архітектури та безпеки після implementer'а — окремі агенти; у цій папці їх поки немає. Planner та implementer
  лише залишають для них розділ **For reviewers**.
- Записи в `INSIGHTS.md` робить основна сесія (skill `engineering-insights`); implementer подає лише кандидатів.

## Дозволи

| Інструмент | researcher | planner | implementer |
|---|---|---|---|
| `Read`, `Grep`, `Glob` | так | так | так |
| `Bash` | лише перегляд (git-історія, `ls`, `wc`, `find`) і один наявний тест або typecheck | лише перегляд і дві read-only перевірки: `check-shared-sync.mjs`, `check-layers.mjs` | так: перевірки з плану; без змін git-стану, середовища і без правок файлів через shell |
| `Write` | ні | лише `specs/<feature>/plan*.md` | так |
| `Edit` | ні | ні | так |
| `WebSearch`, `WebFetch` | так | ні | ні |
| `NotebookEdit`, `Skill`, `Agent` | ні | ні | ні |

Чим це тримається:

- **Frontmatter** (`tools`, `disallowedTools`) — перелік інструментів для всіх трьох агентів.
- **Hook** — лише у planner: [`planner-write-guard.mjs`](../hooks/planner-write-guard.mjs) (PreToolUse, підключений у
  frontmatter агента) пропускає запис тільки у файл плану і блокує shell-команди, що пишуть, змінюють git-стан,
  ставлять пакети чи ходять у мережу. Це перевірка тексту команди, а не пісочниця; на зламаному вході пропускає.
- **Текст агента** — усе інше: read-only Bash у researcher і всі обмеження implementer'а (do-not-touch, git, середовище)
  тримаються лише на його правилах.

Skills агенти читають як файли через `Read` (`.claude/skills/<name>/SKILL.md`), а не через інструмент `Skill`.

Перелік агентів читається на старті сесії: новий або перейменований агент доступний після перезапуску. Обхід через
`general-purpose` («прочитай файл агента і дій за ним») знімає обмеження frontmatter і hook — див. запис у
[INSIGHTS.md](../../INSIGHTS.md) «Новий агент із `.claude/agents/` недоступний у сесії, в якій його створено».

## Вхідні та вихідні артефакти

| Агент | Вхід | Вихід | Якщо вхід непридатний |
|---|---|---|---|
| researcher | Одне конкретне питання, межі пошуку, що читач зробить із відповіддю | Лише фінальне повідомлення: звіт `Repository research` або `External research` (обидва режими — два звіти і `Combined conclusion`). Розділи: Answer, Findings з доказами (`path:line`, команда, URL), References / Sources, Not found (завжди), Open questions | `Clarification needed` — до п'яти питань, без дослідження |
| planner | Мета, межі, критерії приймання або `specs/<feature>/spec.md` (і `ui.md` поруч) | Файл `specs/<feature>/plan.md` (або `plan-<suffix>.md` поруч із наявним планом) і коротке повідомлення `Plan ready`: підсумок, задачі, skills, припущення, відкриті питання, неперевірене | `Clarification needed` — до п'яти питань, без плану |
| implementer | Шлях до плану і, за бажанням, номери задач (типово — усі невиконані, по порядку) | Незакомічені зміни в робочому дереві; позначені `- [x]` кроки у файлі плану; фінальне повідомлення `Implementation Report` зі статусом `DONE` / `PARTIAL` / `BLOCKED`: задачі, змінені файли, перевірки з доказами, відхилення, незроблене, For reviewers, INSIGHTS candidates | `Cannot start` — нічого не змінює |

Що з плану читає implementer: **Skills the implementer will apply**, **INSIGHTS applied**, **Global Constraints**,
**Tasks** (файли, Consumes / Produces, кроки з командою перевірки), **Verification**, **Out of scope**.

## Джерела правил: planner

Planner не вводить власних інженерних правил — він збирає в план ті, що вже записані в проєкті. Нижче — де саме.
Зовнішніх джерел для самих агентів у репозиторії не зафіксовано; вони є у skills (їхні `references/`).

| Правило агента | Джерело |
|---|---|
| Порядок читання, карта пакетів, команди, do-not-touch | [CLAUDE.md](../../CLAUDE.md) і `CLAUDE.md` пакетів: [server](../../server/CLAUDE.md), [client](../../client/CLAUDE.md), [reviewer-core](../../reviewer-core/CLAUDE.md), [e2e](../../e2e/CLAUDE.md) |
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
| Вибір skills для кожного файлу; доповнити, якщо план щось пропустив | Рядок `**Skills:**` задачі в плані, звірений із [`pr-self-review/routing.json`](../skills/pr-self-review/routing.json); далі `SKILL.md` кожного skill — каталог у [skills/README.md](../skills/README.md) |
| Файли змінювати лише через `Edit` / `Write`, не через shell | `INSIGHTS.md` «Вихідні файли у checkout мають CRLF» (Update 2026-12-08: скрипти обнулили й зіпсували файли) |
| Do-not-touch: міграції, обидві копії `vendor/shared`, вендорений код | `CLAUDE.md` («Do-not-touch»); [`.claude/rules/migrations.md`](../rules/migrations.md); `server/CLAUDE.md`, `client/CLAUDE.md` («Do-not-touch») |
| Не послаблювати перевірки, щоб пройти | Файли, які заборонено чіпати: `known-violations.json` і `depcruise.onion.cjs` у [`onion-architecture`](../skills/onion-architecture/SKILL.md), `scripts/shared-sync-baseline.json`, межі модулів в ESLint (`server/CLAUDE.md`, `client/CLAUDE.md`, «Команди») |
| Не міняти середовище: без `docker compose down -v`, без `db:migrate` / `db:seed` поза планом | `CLAUDE.md` («Gotchas»); `INSIGHTS.md` «Docker-том і `down -v`» |
| Стандартний набір перевірок для пакета | «Команди» в `CLAUDE.md` кожного пакета і його `package.json`; `scripts/check-shared-sync.mjs` |
| Для перевірок `server` потрібні встановлені залежності `reviewer-core` | `reviewer-core/CLAUDE.md` («Gotchas»: пакет споживається як TypeScript-вихідники через alias) |
| Перевірки з Docker — лише за планом і за наявності Docker | `server/CLAUDE.md` («Команди»); `e2e/CLAUDE.md` («Команди»); [TESTING.md](../../TESTING.md) |
| Сторонній тест, що падає, звіряти з відомими падіннями і не лагодити | **Global Constraints** плану; `server/INSIGHTS.md` «8 серверних unit-тестів падають на Windows ще до будь-яких змін» |
| Не писати `INSIGHTS.md`, подавати кандидатів | `CLAUDE.md` («Далі читати»: журнал веде skill [`engineering-insights`](../skills/engineering-insights/SKILL.md)); `INSIGHTS.md` «INSIGHTS.md захищено від перезапису hook'ом» |
| Не запускати `pr-self-review`, не робити рев'ю | [`pr-self-review/SKILL.md`](../skills/pr-self-review/SKILL.md) — лише вручну (`/pr-self-review`); рев'ю — окремі агенти |
| Skills читати файлами, без інструмента `Skill` | `INSIGHTS.md` «Skill `engineering-insights` не викликається через інструмент Skill» |
| Без комітів, push і PR; лише задачі з плану; при розбіжності плану й коду — зупинитись і звітувати | Власна межа ролі: план — це дизайн, комітить власник |

## Як підтримувати

- Новий агент — файл `<name>.md` із frontmatter (`name`, `description`, `model`, `tools`, `disallowedTools`) і рядок у
  таблицях цього README. У README frontmatter не додавати: це документ, а не агент.
- Змінюєш файл із колонки «Джерело» (`CLAUDE.md`, `routing.json`, skill, rule) — перевір відповідне правило в агенті:
  агенти посилаються на джерела, але команди та шляхи з них цитують у своєму тексті.
- Змінюєш дозволи planner — онови і frontmatter, і `planner-write-guard.mjs`: це два незалежні шари.
