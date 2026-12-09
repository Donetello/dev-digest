# frontend-ui-architecture

**Версія:** 1.0.0 · **Оновлено:** 2026-12-07 · **Джерела перевірено:** 2026-12-06

Скіл для AI-агента: процедура рішень про те, де в React / Next.js (App Router) проєкті має лежати код і як його ділити. Лише архітектура й організація коду. Продуктивність, правила хуків, стилі, тести й API фреймворку свідомо не охоплено — це зона скілів `react-best-practices` і `next-best-practices` та документації фреймворку.

Цей README — для людей: звідки взято кожне правило, де джерела розходяться і що лишилось неперевіреним. Агенту для роботи він не потрібен.

## Що всередині

| Файл | Що містить |
|---|---|
| [SKILL.md](SKILL.md) | Процедура з п'яти кроків: наслідуй проєкт → розміщуй за областю дії → імпорти в один бік → обери тип модуля → діли компоненти за відповідальністю; межі Next.js; типові помилки |
| [references/placement.md](references/placement.md) | Структури папок, feature folders, FSD, константи, `lib`/`utils`/`helpers`, barrel-файли, іменування |
| [references/components-and-logic.md](references/components-and-logic.md) | Тригери поділу компонента, композиція, хук чи функція, шари бізнес-логіки, стан, клієнтський API-шар |
| [references/nextjs-app-router.md](references/nextjs-app-router.md) | Організація `app/`, межа server/client, Data Access Layer, Server Actions, Route Handlers, proxy/middleware |
| [references/enforcement.md](references/enforcement.md) | Конфіги лінтерів, що перетворюють правила на помилки збірки |
| [evals/](evals/) | Три тестові сценарії для перевірки скіла |

## Головні рішення скіла

1. **Спершу конвенція проєкту.** Скіл не нав'язує структуру: наявна послідовна конвенція важить більше за будь-яке правило звідси. Дефолти діють лише там, де проєкт мовчить.
2. **Граф імпортів важливіший за назви папок.** Єдиний інваріант, на якому сходяться всі джерела: `shared -> features -> app`, без імпортів між сусідами.
3. **Драбина розміщення.** Код живе на найнижчому рівні, звідки його бачать усі споживачі, і піднімається лише з другим реальним споживачем.
4. **Тест на хук.** Функція, що не викликає хуків, — не хук.
5. **Поділ за відповідальністю.** Жодне джерело не дає ліміту рядків чи пропсів, тож скіл його не вигадує.
6. **Версійні API Next.js не переказуються.** Скіл відсилає до документації встановленої версії.

Правила, позначені в reference-файлах як **(default)**, — це власний синтез цього скіла там, де джерела розходяться або мовчать, а не цитата джерела. Найпомітніші з них: «тонка `page.tsx`», словник `lib`/`utils`/`helpers`, розміщення Server Actions у feature-структурі.

## Застереження щодо доказової бази

- Сторінки джерел читалися через інструмент, що їх переказує. **Формулювання не звірено дослівно** — перед цитуванням перевіряйте оригінал. Найбільше це стосується bulletproof-react (дерево папок і ESLint-конфіг відновлено з переказу).
- Конфіги в `references/enforcement.md` з позначкою *(assembled)* зібрано з документованих опцій, а не скопійовано з документації. Перевірте їх на поточній версії інструмента.
- Твердження про версії Next.js (16.x, `proxy.ts` замість `middleware.ts`, лінтер не запускається під час `next build`) взято з нотаток дослідження від 6 грудня 2026 року і не перевірялися повторно.

## Версіонування

Версія зберігається у frontmatter `SKILL.md` (`metadata.version`) і в шапці цього README; змінювати обидва місця разом. Схема — semver:

- **major** — змінилась процедура або дефолт, через який агент розміщуватиме код інакше;
- **minor** — нові правила, розділи чи reference-файли;
- **patch** — уточнення формулювань, оновлення джерел.

### Історія змін

| Версія | Дата | Зміни |
|---|---|---|
| 1.0.0 | 2026-12-07 | Перша версія: процедура розміщення, чотири reference-файли, реєстр джерел, три eval-сценарії |

## Як перевірити скіл

У `evals/` лежать три сценарії (розміщення нової фічі в наявному проєкті, рефакторинг «товстого» компонента, розділення серверного доступу до даних у Next.js). Кожен — папка з `prompt.md`, `case.yaml` і твердженнями в `graders/`. З Claude Code їх можна прогнати з папки скіла:

```powershell
claude plugin eval . --allow-tools Write,Edit,Bash
```

Це справжні платні запуски моделі.

## Розбіжності між джерелами та що обрав скіл

| Питання | Позиція А | Позиція Б | Що робити в skill |
|---|---|---|---|
| Групування на масштабі | За фічами: [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md), [Redux](https://redux.js.org/style-guide/), [Wieruch](https://www.robinwieruch.de/react-folder-structure/), [FSD](https://feature-sliced.design/docs/get-started/overview) | За функцією навіть на масштабі: [Comeau](https://www.joshwcomeau.com/react/file-structure/) | Наслідувати наявну конвенцію; feature-based — лише для нового чи неструктурованого коду |
| Назви підпапок фічі | Технічні (`components`, `hooks`, `types`): bulletproof-react | За призначенням (`ui`, `api`, `model`), технічні не радять: [FSD](https://feature-sliced.design/docs/reference/slices-segments) | Обрати один словник і оголосити |
| Що таке «фіча» | Широкий доменний модуль: bulletproof-react | Лише перевикористовувана взаємодія; «не все має бути фічею»: [FSD Layers](https://feature-sliced.design/docs/reference/layers) | Дати визначення явно |
| Крос-імпорти | Заборонені повністю: bulletproof-react, Wieruch | Заборонені, але `@x` для сутностей: [FSD Public API](https://feature-sliced.design/docs/reference/public-api) | Заборона за замовчуванням |
| UI лише однієї сторінки | У слайсі сторінки: FSD; у `_components` сегмента: bulletproof nextjs-app | Не вкладати фічі в папки маршрутів: Wieruch | Route-private UI — в `_components/`; перевикористовуване — у `features/` |
| Тонкий `app/` | `page.tsx` як однорядковий ре-експорт: [FSD with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) | Колокація в сегментах; офіційно дозволено обидва: [Next.js](https://nextjs.org/docs/app/getting-started/project-structure) | Визначати за наявним проєктом |
| Barrel-файли | Уникати: bulletproof-react, [TkDodo](https://tkdodo.eu/blog/please-stop-using-barrel-files), Vercel skill | Обов'язковий публічний API слайсу: FSD; на компонент — прийнятно, вартість мала: Comeau | Без загальних barrel-ів і `export *`; щонайбільше один індекс на фічу, окремо для сервера |
| Глобальні константи | Один `src/constants.ts`: Comeau | За призначенням (`shared/config`, `shared/routes`): FSD; лише `config`: bulletproof-react | За призначенням |
| Значення `lib` | Обгортки сторонніх бібліотек: bulletproof-react, Wieruch | Сфокусовані внутрішні бібліотеки: FSD | Оголосити словник |
| `helpers` проти `utils` | Розрізняє лише Comeau | Один кошик `utils`/`common`: bulletproof-react, Wieruch, Redux; FSD проти звалища | Оголосити словник |
| Папка `types/` | Підтримують bulletproof-react, Wieruch | FSD не радить таку назву сегмента | Типи фічі — у фічі, спільні — окремо |
| Регістр файлів | kebab-case: bulletproof-react, Wieruch, приклади Next.js | PascalCase для компонентів: Comeau, [Airbnb](https://github.com/airbnb/javascript/tree/master/react) (застарів), приклади Redux; snake_case: [Google](https://google.github.io/styleguide/tsguide.html) | Наявна конвенція, інакше kebab-case |
| Default чи named exports | Заборона default: Google; named: Cursor rules | Default у прикладах Next.js для сторінок, layout-ів і компонентів | Named скрізь, окрім файлів, де Next.js потребує default (вимогу слід підтвердити за API reference) |
| Alias чи відносні імпорти | Завжди `@/*`: bulletproof-react | Відносні в межах проєкту: Google; alias із застереженнями: Comeau; відносні всередині слайсу, абсолютні між: FSD | Відносні всередині фічі, `@/` між модулями |
| Один компонент на файл | Суворо: Airbnb (застарів) | Кілька дозволено: [react.dev](https://react.dev/learn/importing-and-exporting-components) | Один експортований на файл |
| Коли ділити компонент | Проєктувати ієрархію наперед: react.dev | Лише за реального болю: [Dodds](https://kentcdodds.com/blog/when-to-break-up-a-component-into-multiple-components) | Початково за ієрархією, далі за тригерами |
| Булеві пропси | Критично уникати, без застережень: Vercel skill | Не застосовувати інверсію контролю для одного випадку: [Dodds](https://kentcdodds.com/blog/inversion-of-control) | Зберегти застереження |
| Контекст для стану | Допустимий сценарій (reducer + context): [react.dev](https://react.dev/learn/passing-data-deeply-with-context) | Лише dependency injection: [TkDodo](https://tkdodo.eu/blog/zustand-and-react-context) | Контекст для стабільних екземплярів і сервісів |
| Хук на кожен запит | Так: [bulletproof api-layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md), [TkDodo 2020](https://tkdodo.eu/blog/practical-react-query) | Фабрика `queryOptions`: [TkDodo 2024](https://tkdodo.eu/blog/the-query-options-api) | Для v5 — `queryOptions`; згадати альтернативу |
| Глибина шарів | Два шари (дія -> DAL): [Next.js](https://nextjs.org/docs/app/guides/data-security) | П'ять шарів із DI-контейнером: [nextjs-clean-architecture](https://github.com/nikolovlazar/nextjs-clean-architecture) | Два шари за замовчуванням |
| Де перевіряти auth і валідацію | Authn + authz у функції DAL: Next.js | Authn і валідація в контролерах, authz у use cases: nextjs-clean-architecture | DAL; валідація — в дії або DAL |
| Де жити інвалідації кешу | У `"use server"`-дії: Next.js | Поруч із запитами: FSD | Константи тегів біля запитів, виклик — у дії |
| Proxy та дії | Дії успадковують контроль доступу сторінки: [пост 2023](https://nextjs.org/blog/security-nextjs-server-components-actions) | Перевіряти в кожній Server Function: [Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) | Чинна документація |
| Proxy всередині офіційних docs | Останній засіб, без спільних модулів: Proxy reference | Приклад імпортує `@/app/lib/session` і радить запускати на всіх маршрутах: [Authentication](https://nextjs.org/docs/app/guides/authentication) | Тонкий самодостатній proxy |
| Кількість правил у Vercel skill | «40+ правил»: README | Близько 70 ідентифікаторів: SKILL.md | README застарів |

Внутрішні неузгодженості окремих джерел: у FSD-гайді для Next.js дерево показує `app/api/get-example/route.ts`, а текст — `app/api/example/route.ts`, і гайд досі говорить про middleware без згадки `proxy.ts` та не охоплює Server Actions; у t3-env приклад шляху `./app/env` не збігається з `src/env.ts` на тій самій сторінці.

## Реєстр джерел

Усі сторінки читалися 6 грудня 2026 року. «Без дати» означає, що сторінка дати не показує.

### React: структура проєкту та розміщення коду

| Джерело | Автор | Дата | Статус |
|---|---|---|---|
| [bulletproof-react: project-structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) ([raw](https://raw.githubusercontent.com/alan2207/bulletproof-react/master/docs/project-structure.md)) | Alan Alickovic | без дати | Актуальне; зміст отримано в переказі |
| [bulletproof-react: project-standards](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-standards.md) ([raw](https://raw.githubusercontent.com/alan2207/bulletproof-react/master/docs/project-standards.md)) | Alan Alickovic | без дати | Актуальне |
| [bulletproof-react: components-and-styling](https://github.com/alan2207/bulletproof-react/blob/master/docs/components-and-styling.md) | Alan Alickovic | без дати | Актуальне |
| [bulletproof-react: state-management](https://github.com/alan2207/bulletproof-react/blob/master/docs/state-management.md) | Alan Alickovic | без дати | Актуальне |
| [bulletproof-react: api-layer](https://github.com/alan2207/bulletproof-react/blob/master/docs/api-layer.md) | Alan Alickovic | без дати | Актуальне; «хук на запит» давніший за `queryOptions` |
| [bulletproof-react: apps/nextjs-app](https://github.com/alan2207/bulletproof-react/tree/master/apps/nextjs-app) ([дерево через API](https://api.github.com/repos/alan2207/bulletproof-react/git/trees/master?recursive=1)) | Alan Alickovic | без дати | Прочитано лише дерево; версія Next.js невідома |
| [FSD: Overview](https://feature-sliced.design/docs/get-started/overview) | FSD core team | без дати, v2.1 | Актуальне; на сторінці були сторонні рекламні посилання, проігноровані |
| [FSD: Layers](https://feature-sliced.design/docs/reference/layers) | FSD core team | v2.1 | Актуальне |
| [FSD: Slices and segments](https://feature-sliced.design/docs/reference/slices-segments) | FSD core team | v2.1 | Актуальне |
| [FSD: Public API](https://feature-sliced.design/docs/reference/public-api) | FSD core team | v2.1 | Актуальне |
| [Legacy React docs: File Structure](https://legacy.reactjs.org/docs/faq-structure.html) | React team (Meta) | без дати | Застарілий сайт; порада досі цитована |
| [react.dev: Importing and Exporting Components](https://react.dev/learn/importing-and-exporting-components) | React team | без дати | Актуальне |
| [Colocation](https://kentcdodds.com/blog/colocation) | Kent C. Dodds | 17.06.2019 | Принцип чинний |
| [AHA Programming](https://kentcdodds.com/blog/aha-programming) | Kent C. Dodds | 22.06.2020 | Чинне |
| [React Folder Structure in 5 Steps](https://www.robinwieruch.de/react-folder-structure/) | Robin Wieruch | оновлено 05.05.2026 | Актуальне, найсвіжіше |
| [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) | Josh W. Comeau | 15.03.2022, оновлено 03.12.2025 | Актуальне |
| [Redux Style Guide](https://redux.js.org/style-guide/) | Redux team (Mark Erikson) | без дати | Актуальне |
| [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) | Dominik Dorfmeister (TkDodo) | 26.07.2024 | Актуальне |
| [TypeScript Handbook: Enums](https://www.typescriptlang.org/docs/handbook/enums.html) | TypeScript team | без дати | Актуальне |
| [Airbnb React/JSX Style Guide](https://github.com/airbnb/javascript/tree/master/react) | Airbnb | без дати | Застаріле (ера класових компонентів) |
| [react-file-structure.surge.sh](https://react-file-structure.surge.sh/) | автор не вказаний; посилання на твіт dan_abramov | без дати | Однорядкова сторінка |

### React: дизайн компонентів, стан і бізнес-логіка

| Джерело | Автор | Дата | Статус |
|---|---|---|---|
| [Thinking in React](https://react.dev/learn/thinking-in-react) | React team | без дати | Актуальне |
| [Choosing the State Structure](https://react.dev/learn/choosing-the-state-structure) | React team | без дати | Актуальне |
| [Sharing State Between Components](https://react.dev/learn/sharing-state-between-components) | React team | без дати | Актуальне |
| [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) | React team | без дати | Актуальне |
| [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) | React team | без дати | Актуальне |
| [Keeping Components Pure](https://react.dev/learn/keeping-components-pure) | React team | без дати | Актуальне |
| [Passing Data Deeply with Context](https://react.dev/learn/passing-data-deeply-with-context) | React team | без дати | Актуальне |
| [Using TypeScript](https://react.dev/learn/typescript) | React team | без дати | Актуальне |
| [When to break up a component](https://kentcdodds.com/blog/when-to-break-up-a-component-into-multiple-components) | Kent C. Dodds | 19.07.2019 | Чинне |
| [Application State Management with React](https://kentcdodds.com/blog/application-state-management-with-react) | Kent C. Dodds | 21.07.2020 | Принципи чинні, згадки інструментів застаріли |
| [Inversion of Control](https://kentcdodds.com/blog/inversion-of-control) | Kent C. Dodds | 18.11.2019 | Чинне |
| [Compound Components with React Hooks](https://kentcdodds.com/blog/compound-components-with-react-hooks) | Kent C. Dodds | 18.02.2019 | Патерн чинний; синтаксис до React 19 |
| [Modularizing React Applications](https://martinfowler.com/articles/modularizing-react-apps.html) | Juntao Qiu | 16.02.2023 | Актуальне |
| [Headless Component](https://martinfowler.com/articles/headless-component.html) | Juntao Qiu | 07.11.2023 | Актуальне |
| [Clean Architecture on Frontend](https://bespoyasov.me/blog/clean-architecture-on-frontend/) | Alex Bespoyasov | 02.09.2021 | Авторська думка; автор сам попереджає про надмірність |
| [Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) | Dan Abramov | 2015, оновлення 2019 | Застаріле як правило; сторінку не прочитано (403) |
| [Practical React Query](https://tkdodo.eu/blog/practical-react-query) | TkDodo | 16.11.2020, оновлено 21.10.2023 | Частково замінене `queryOptions` |
| [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) | TkDodo | 13.06.2021, оновлено 23.04.2022 | Фабрику ключів замінено фабрикою `queryOptions` |
| [The Query Options API](https://tkdodo.eu/blog/the-query-options-api) | TkDodo | 17.01.2024 | Актуальне (TanStack Query v5) |
| [Zustand and React Context](https://tkdodo.eu/blog/zustand-and-react-context) | TkDodo | 14.04.2024 | Актуальне |
| [Component composition is great btw](https://tkdodo.eu/blog/component-composition-is-great-btw) | TkDodo | 21.09.2024 | Актуальне |
| [Vercel composition-patterns: AGENTS.md](https://raw.githubusercontent.com/vercel-labs/agent-skills/main/skills/composition-patterns/AGENTS.md) | Vercel Engineering | v1.0.0, січень 2026 | Актуальне; написане для ШІ-агентів |

### Next.js App Router

| Джерело | Автор | Дата | Статус |
|---|---|---|---|
| [Project structure](https://nextjs.org/docs/app/getting-started/project-structure) | Next.js docs (Vercel) | оновлено 21.07.2026 | Актуальне (16.x); діаграми-зображення не прочитано |
| [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) | Next.js docs | 25.11.2026 | Актуальне |
| [Server and Client boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) | Next.js docs | 05.10.2026 | Актуальне |
| [Data Security](https://nextjs.org/docs/app/guides/data-security) | Next.js docs | 11.11.2026 | Актуальне |
| [Mutating Data](https://nextjs.org/docs/app/getting-started/mutating-data) | Next.js docs | 14.10.2026 | Актуальне |
| [Backend for Frontend](https://nextjs.org/docs/app/guides/backend-for-frontend) | Next.js docs | 04.12.2026 | Актуальне |
| [Authentication](https://nextjs.org/docs/app/guides/authentication) | Next.js docs | 03.12.2026 | Актуальне |
| [proxy file convention](https://nextjs.org/docs/app/api-reference/file-conventions/proxy) | Next.js docs | 01.12.2026 | Актуальне (16.0+) |
| [Caching](https://nextjs.org/docs/app/getting-started/caching) | Next.js docs | 03.12.2026 | Актуальне (з `cacheComponents`) |
| [Production checklist](https://nextjs.org/docs/app/guides/production-checklist) | Next.js docs | 25.11.2026 | Актуальне |
| [Next.js blog](https://nextjs.org/blog) | Next.js | найновіший пост 02.12.2026 | Індекс релізів |
| [Next.js 16](https://nextjs.org/blog/next-16) | Jimmy Lai, Josh Story, Sebastian Markbåge, Tim Neutkens | 21.10.2025 | Актуальне для 16.0 |
| [How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions) | Sebastian Markbåge | 23.10.2023 | Частково застаріле (13.5/14) |
| [react.dev: 'use server'](https://react.dev/reference/rsc/use-server) | React docs | без дати | Актуальне (React 19) |
| [What Does "use client" Do?](https://overreacted.io/what-does-use-client-do/) | Dan Abramov | 25.04.2025 | Актуальне |
| [FSD: Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) | FSD docs | без дати, v2.1 | Не згадує `proxy.ts` і Server Actions |
| [nextjs-clean-architecture](https://github.com/nikolovlazar/nextjs-clean-architecture) | Lazar Nikolov | без дати | Версія Next.js не вказана |
| [Vercel rule: bundle-barrel-imports](https://github.com/vercel-labs/agent-skills/blob/main/skills/react-best-practices/rules/bundle-barrel-imports.md) | Vercel Labs | без дати | Посилається на Next.js 13.5+ |
| [shadcn/ui: Next.js installation](https://ui.shadcn.com/docs/installation/next) | shadcn | без дати | Актуальне |
| [t3-env: Next.js](https://env.t3.gg/docs/nextjs) | T3 OSS | без дати | Має інструкції для Next.js 16+ |

### Наявні skill-и, правила для агентів і формат skill

| Джерело | Автор | Дата | Статус |
|---|---|---|---|
| [vercel-labs/agent-skills README](https://github.com/vercel-labs/agent-skills/blob/main/README.md) | Vercel | без дати | Актуальне; число правил застаріле |
| [react-best-practices SKILL.md](https://github.com/vercel-labs/agent-skills/blob/main/skills/react-best-practices/SKILL.md) | Vercel | v1.0.0 | Актуальне; переважно продуктивність |
| [composition-patterns SKILL.md](https://github.com/vercel-labs/agent-skills/blob/main/skills/composition-patterns/SKILL.md) | Vercel | v1.0.0 | Актуальне; повністю архітектурне |
| [Next.js: AI coding agents guide](https://nextjs.org/docs/app/guides/ai-agents) | Next.js docs | 01.12.2026 | Актуальне |
| [vercel-labs/next-skills](https://github.com/vercel-labs/next-skills) | Vercel Labs | без дати | Замінене; skill-и перенесено в репозиторій Next.js |
| [AGENTS.md outperforms skills in our agent evals](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals) | Jude Gao (Vercel) | 27.01.2026 | Актуальне |
| [next-devtools-mcp README](https://github.com/vercel/next-devtools-mcp/blob/main/README.md) | Vercel | 0.4.0 | Діагностика, не архітектура |
| [feature-sliced/skills](https://github.com/feature-sliced/skills) | feature-sliced | без дати | Актуальне; прочитано лише README |
| [skills.sh: feature-sliced-design](https://www.skills.sh/feature-sliced/skills/feature-sliced-design) | skills.sh | без дати | Лише лістинг |
| [Tessl review: aiko-atami/fsd](https://tessl.io/registry/skills/github/aiko-atami/fsd/feature-sliced-design/review) | Tessl | без дати | Лише пошуковий лістинг |
| [awesome-cursorrules](https://github.com/PatrickJS/awesome-cursorrules) | PatrickJS та спільнота | без дати | Актуальне |
| [Cursor rule: nextjs-app-router](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/nextjs-app-router-cursorrules-prompt-file.mdc) | спільнота | без дати | Плоский список без обґрунтувань |
| [Cursor rule: nextjs-react-typescript](https://github.com/PatrickJS/awesome-cursorrules/blob/main/rules/nextjs-react-typescript-cursorrules-prompt-file.mdc) | спільнота | без дати | Змішане зі стилями й продуктивністю |
| [anthropics/skills README](https://github.com/anthropics/skills/blob/main/README.md) | Anthropic | без дати | Актуальне |
| [Agent Skills specification](https://agentskills.io/specification) | agentskills.io | без дати | Актуальне |
| [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) | Anthropic | без дати | Актуальне |
| [Claude Code: Skills](https://code.claude.com/docs/en/skills) | Anthropic | без дати | Актуальне; останні ~12 тис. символів не прочитано |
| [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) | Barry Zhang, Keith Lazuka, Mahesh Murag | 16.10.2025 | Актуальне |

### Інструменти контролю та стильові гайди

| Джерело | Автор | Дата | Статус |
|---|---|---|---|
| [JS Boundaries: quick start](https://www.jsboundaries.dev/docs/quick-start/) | Javier Brea | v7.4.5 | Актуальне |
| [eslint-plugin-boundaries README](https://github.com/javierbrea/eslint-plugin-boundaries/blob/master/README.md) | Javier Brea | v7.4.5 | Актуальне |
| [Steiger README](https://github.com/feature-sliced/steiger/blob/master/README.md) | feature-sliced | бета | API може змінюватися |
| [dependency-cruiser: rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) | Sander Verweij | без дати | Актуальне |
| [Nx: Enforce Module Boundaries](https://nx.dev/docs/features/enforce-module-boundaries) | Nx | без дати | Актуальне |
| [eslint-plugin-check-file README](https://github.com/dukeluo/eslint-plugin-check-file/blob/main/README.md) | Huan Luo (dukeluo) | v3+ | Актуальне |
| [check-file: filename-naming-convention](https://github.com/dukeluo/eslint-plugin-check-file/blob/main/docs/rules/filename-naming-convention.md) | Huan Luo | без дати | Актуальне |
| [Biome: noRestrictedImports](https://biomejs.dev/linter/rules/no-restricted-imports/) | Biome | з v1.6.0 | Актуальне |
| [Biome: noPrivateImports](https://biomejs.dev/linter/rules/no-private-imports/) | Biome | з v2.0.0 | Актуальне |
| [Biome: useFilenamingConvention](https://biomejs.dev/linter/rules/use-filenaming-convention/) | Biome | з v1.5.0 | Актуальне |
| [eslint-plugin-import: order](https://github.com/import-js/eslint-plugin-import/blob/main/docs/rules/order.md) | import-js | без дати | Актуальне |
| [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) | Google | без дати | Актуальне; останні ~29 тис. символів не прочитано |

## Джерела, які не вдалося прочитати або перевірити

Недоступні під час дослідження: пост Дена Абрамова на Medium про container/presentational (HTTP 403; фразу про відмову від патерну підтверджено лише через пошук); patterns.dev (збій DNS); React TypeScript Cheatsheet (404); cursor.directory (HTTP 429); `SKILL.md` офіційного FSD-skill (404 на вгаданому raw-шляху, висновки з README); знятий `next-best-practices` SKILL.md (404); довідкова сторінка Nx з додатковими опціями (404).

Прочитані частково або в переказі: документи bulletproof-react повернуто в переказі, тож точні формулювання, дерево та ESLint-конфіг слід скопіювати з raw-файлу; діаграми трьох стратегій на сторінці Next.js Project structure є зображеннями, а дерева в нотатках — реконструкція; дерево `apps/nextjs-app` обрізане, вміст файлів і версія Next.js не перевірені; сторінка Claude Code Skills та Google TS Style Guide прочитані не до кінця; на react.dev перевірено не всі сторінки щодо порад про папки.

Заплановані, але не отримані: «Screaming Architecture» Роберта Мартіна; гайди Next.js про Server Actions, форми, revalidation, змінні середовища, `instrumentation.ts`, довідка `use client` і `use cache`, гайд оновлення до версії 16 та пости 16.1–16.5; сторінка `optimizePackageImports` і пост Vercel про оптимізацію імпортів пакетів (чи опція досі `experimental` у 16.5 — не перевірено); офіційна документація TanStack Query; `components.json` у shadcn; шаблони Vercel; матеріали Lee Robinson, Jack Herrington, Matt Pocock; документація `eslint-plugin-import` для `no-restricted-paths`; окремі skill-и в `vercel/next.js/tree/canary/skills`; спільнотні FSD-skill-и (`ccheney/robust-skills`, `aiko-atami/fsd`, `constellos/claude-code`) відомі лише з лістингів.

Неперевірені твердження: чи вимагає Next.js саме default export для `page`/`layout` (у прочитаних сторінках це видно лише з прикладів); як `check-file` і Biome обробляють папки `(group)`, `@slot`, `_private`; назви інших правил `eslint-plugin-boundaries` у v7; наявність у Biome правил `noBarrelFile`, `noImportCycles`, `noReExportAll`; lint-правила для розміщення `'use client'`; аргумент про регістронезалежні файлові системи на користь kebab-case; дата, коли bulletproof-react відмовився від barrel-ів; кількість встановлень і зірок skill-ів. Офіційної позиції Next.js чи Vercel щодо FSD або шарів сервісів поза DAL не знайдено.

Сторінки, які планувалося прочитати, але не вдалося отримати (у правилах скіла не використані; варто перевірити при наступному оновленні):

- https://nextjs.org/docs/app/guides/server-actions
- https://nextjs.org/docs/app/guides/environment-variables
- https://nextjs.org/docs/app/guides/upgrading/version-16
- https://nextjs.org/docs/app/api-reference/directives/use-client
- https://vercel.com/blog/how-we-optimized-package-imports-in-next-js
