# INSIGHTS — client

Живий журнал знахідок цього модуля: що неочевидно, що не спрацювало, що повторюється. Дописується skill'ом
`engineering-insights` (`.claude/skills/engineering-insights/`). Правила: тільки в потрібну секцію, один запис = одна
знахідка, дублі розширюємо, а не додаємо; застаріле видаляє людина під час консолідації. Остання ревізія: 2026-11-22.
Наскрізні знахідки проєкту (кілька модулів, Docker, CI, `vendor/shared`) — у [../INSIGHTS.md](../INSIGHTS.md).

Формат запису: `- **<назва>** · YYYY-MM-DD · confirmed|suspected` і 1-3 рядки «симптом → причина → що робити» + доказ.

## What Works
_Підходи й рішення, що спрацювали й неочевидні._

- **Оптимістичне збереження списку: при кількох швидких збереженнях інвалідувати лише в останньому** · 2026-12-08 · confirmed
  Перше збереження закінчується, поки друге ще йде, → його `invalidateQueries` перезапитує старий порядок і показує його
  поверх оптимістичного нового (рядок «стрибає» назад). Дати мутації `mutationKey` і в `onSettled` пропускати інвалідацію,
  якщо `qc.isMutating({ mutationKey }) > 1`. Доказ: `useSetAgentSkills` у `lib/hooks/agents.ts`, тест «no flash» в
  `agents-skills.test.tsx` (падає без перевірки).
  Update 2026-12-08: цього мало — потрібні ще `scope: { id }` (POST-и по черзі, `onMutate` усе одно одразу), відкат в
  `onError` лише коли інших збережень немає, і toast через `onError` хука, а не `mutate(…, { onError })`: v5 кличе
  колбеки виклику тільки для останнього `mutate`. Доказ: тест «failed save with a newer one queued».

- **Кольоровий текст у `<textarea>`: прозорий текст поверх підсвіченого `<pre>`** · 2026-12-08 · confirmed
  `textarea` не фарбує частини тексту. Під нею — `pre aria-hidden` (`position: absolute; inset: 0; pointer-events: none`)
  з тим самим текстом у `span`-ах, у `textarea` — `color: transparent` і `caretColor`. Падінги, шрифт, `lineHeight` і
  `whiteSpace: pre` мають збігатися дослівно; горизонтальний скрол — синхронізувати в `onScroll`
  (`pre.scrollLeft = ta.scrollLeft`). Доказ: редактор body у `skills/_components/ConfigTab` (заголовки markdown синім),
  у браузері рамки й метрики обох елементів однакові.

- **Липкий заголовок під шапкою, що монтується пізніше: callback ref у state, а не `useRef`** · 2026-12-10 · confirmed
  Заголовки груп Smart Diff мають липнути під шапкою PR, а її висота змінна. Шапка рендериться лише після завантаження PR,
  тож `useRef` + effect з `[ref]` бачить `null` і висота лишається 0. Працює: `ref={setHeaderEl}` (`useState`),
  `useElementHeight(el)` з `ResizeObserver` → CSS-змінна `--pr-header-h` на контенті, `top: var(--pr-header-h, 0px)`.
  jsdom цього не перевіряє — лише браузер. Доказ: `PrDetailView/useElementHeight.ts`, `DiffTab/_components/SmartDiffGroups/styles.ts`.

## What Doesn't Work
_Глухі кути й антипатерни: що пробували, чому не вийшло. Найцінніша секція._

- **Список «майстер-деталь», який рендерить кожна сторінка, скидається при переході між елементами** · 2026-12-08 · confirmed
  `/skills`, `/skills/[id]`, `/skills/new` рендерили той самий `SkillsListView` → клік по картці перемонтовував його (Next
  дає сегменту `[id]` ключ зі значенням), і губилися пошук та оптимістичні перемикачі. Спільна ліва колонка — у
  `app/<route>/layout.tsx`, спільний стан — у провайдері там само. Доказ: `app/skills/layout.tsx`, `SkillsLabContext`.

- **Тест «mutateAsync резолвиться після refetch» проходить і без await у `onSuccess`** · 2026-12-08 · confirmed
  Швидкий стаб `fetch` встигає перезавантажити список до кінця `act`, тож тест не ловить регресію. Тримай повторний GET
  на «воротах» (promise), перевір, що `mutateAsync` ще не завершився, відпусти; читай `qc.getQueryData`, а не `result.current`
  (React Query рендерить спостерігачів на своєму таймері). Доказ: `lib/hooks/skills.test.tsx`.

- **`removeQueries` ключа деталі, поки редактор ще відкритий, перезапитує щойно видалений елемент** · 2026-12-08 · confirmed
  Після `DELETE /agents/:id` хук робив `removeQueries(agent(id))`, а `ConfigTab` чекав `agents.refetch()` перед переходом:
  наступний ререндер спостерігача заново будує запит → `GET /agents/:id` → 404 (видно в мережі, на екрані не встигло).
  Працює: у `onSuccess` прибрати елемент із кешу списку (`setQueryData(list => list.filter(...))`) + інвалідувати список,
  деталь лишити збирачу сміття, і переходити одразу, без `await`. Доказ: `useDeleteAgent` у `lib/hooks/agents.ts`.

- **Кнопка, що стає `disabled` від власного натискання, губить фокус клавіатури** · 2026-12-14 · confirmed
  Стрілка «вгору» довела рядок до початку списку → отримала `disabled` → `document.activeElement` став `BODY`, і Tab починає
  зі шапки. Що робити: `aria-disabled` + перевірка в `onClick`, а не `disabled`. Доказ: `ContextRow.tsx`, тест фокуса в
  `ContextTab.test.tsx`, браузер. Той самий `disabled` лишився в `SkillsTab/_components/SkillRow/SkillRow.tsx:70,78`.
  Update 2026-12-14: у `SkillRow.tsx` виправлено так само (тест у `SkillsTab.test.tsx`, браузер).

## Codebase Patterns
_Конвенції й архітектурні рішення, яких немає в коді чи документації._

- **Сторінку скролить внутрішній контейнер app-shell, а не `window`** · 2026-12-15 · confirmed
  `window.scrollY` завжди 0, тож збереження/відновлення позиції через `window.scrollTo` нічого не робить: після Back з
  Files changed у PR Brief фокус стояв на потрібній кнопці, але вона була на ~750 px вище видимої області. Що робити: брати
  `scrollTop` найближчого предка з `overflow-y: auto|scroll`, а після фокусу — `scrollIntoView({block:"nearest"})`. jsdom
  цього не бачить (тест хука був зелений), знайшов лише браузер. Доказ: `PrDetailView/useBriefJump.ts` (`scrollParent`).

- **`vendor/ui` при reduced motion гасить усі анімації до 0.01 ms через `!important`** · 2026-12-15 · confirmed
  `client/src/vendor/ui/styles.css:287-292` ставить `animation-duration: 0.01ms !important` на `*`, тож «статична» підсвітка
  на 2 с при reduced motion зникає миттєво. Браузерна панель Claude звітує `prefers-reduced-motion: reduce`, тож там (і на
  записі демо з неї) це видно завжди. Що робити: тривалість власного правила теж з `!important` на класі (клас сильніший за
  `*`), vendor/ui не чіпати. Доказ: `getComputedStyle(.brief-target-line).animationDuration` = `1e-05s`.

- **Ключі запитів — лише з `lib/hooks/query-keys.ts`, спільні мапи маршруту — поруч із `page.tsx`** · 2026-12-07 · confirmed
  `queryKeys.*` — єдине джерело ключів TanStack Query (у barrel `lib/hooks` не реекспортується). Мапи й хелпери, спільні для
  `_components` одного маршруту, живуть у `constants.ts`/`helpers.ts` біля `page.tsx`; дочірній сегмент може імпортувати файли
  батьківського. `repoFullName`/`headSha` на сторінці PR ідуть через `pr-context.tsx`, а не пропсами.
  Update 2026-12-08: підтверджено на `/skills` — вкладки скіла (`SKILL_TABS`) переїхали з `SkillDetail/constants.ts` у
  `app/skills/constants.ts`, бо їх читають і сайдбар, і сторінка; лінтер такого імпорту всередині маршруту не ловить.

- **Новий верхній маршрут сам обгортає себе в `AppShell`, інакше сторінка без сайдбару й шапки** · 2026-12-19 · confirmed
  Shell не дає кореневий layout: кожен маршрут робить це сам (`agents/layout.tsx` → `AgentsLayout`, `skills` →
  `SkillsLabLayout`, view `settings`/`repos/**`). `/eval` з SPEC-04 спершу рендерився на порожньому тлі, а тести view були
  зелені. Новий маршрут: `layout.tsx` → клієнтський `<Route>Layout` з `<AppShell crumb={…}>` і тест, що пункт nav активний.
  Доказ: `client/src/app/eval/_components/EvalLayout/` (SPEC-04, 2026-12-19).

- **`const body = () => <JSX/>` усередині компонента блокує PR у `/pr-self-review`** · 2026-12-23 · confirmed
  Функція з малої літери, що повертає JSX і викликається як `{body()}`, працює без помилок, але skill `react-best-practices` позначає
  правило «Render Factories» як CRITICAL, тож вердикт — `BLOCKED`. Одні рев'юери ставлять critical, інші major. Що робити: стани екрана —
  окремий компонент на рівні модуля з ранніми `return` (не всередині батька: піддерево перемонтовуватиметься). Приклад:
  `multi-agent/[id]/_components/MultiRunView/RunContent.tsx`. Старий такий хелпер лишився в `DiffTab.tsx`.

- **Компонент із `useTranslations` ламає тести без `NextIntlClientProvider`** · 2026-12-07 · confirmed
  Після перенесення рядків у `messages/en/*.json` тест мусить рендерити з провайдером (приклад: `ReviewRunAccordion.test.tsx`).
  Новий файл простору назв реєструвати не треба: `src/i18n/request.ts` читає всі `messages/en/*.json`. JSON там у LF — не
  переводити в CRLF.
  Update 2026-12-08: спільний компонент з `components/` може читати чужий простір назв (`SkillTypeBadge` → `skills`), тож
  тест вкладки агента дає провайдеру і `agents`, і `skills` — інакше `MISSING_MESSAGE: Could not resolve 'skills'`.
  Update 2026-12-10: «JSON у LF» — лише в репозиторії; у робочому дереві `messages/*.json` у CRLF (autocrlf,
  `git ls-files --eol` → `i/lf w/crlf`). Edit зберігає CRLF, тож нічого не робити; див. запис про CRLF у ../INSIGHTS.md.

- **Лічильники severity рахують «після Hide low confidence, до фільтра severity»** · 2026-11-23 · confirmed
  Рахунок мусить збігатися зі списком, а список = `visibleFindings(findings, hideLow, severity)`; dismissed-знахідки в ньому
  лишаються (приглушені), тож рахуються теж, на відміну від `blockers` у шапці `ReviewRunAccordion` (CRITICAL без
  `dismissed_at`). Лічильники — з пропсів `findings`, після accept/dismiss `invalidateQueries(["reviews", prId])` оновлює їх
  без перезавантаження. Доказ: `FindingsPanel/{helpers.ts,FindingsPanel.tsx}`, `FindingsPanel.test.tsx`.
  Update 2026-12-08: `SeverityCounters` видалено — тепер один `FindingsFilterBar` на всю вкладку (мультивибір severity,
  категорія, Hide low confidence); числа на чипах — `severityCounts` у `FindingsPanel/helpers.ts`: після hide-low і категорії,
  до набору severity. `FindingsPanel` — простий список без власного фільтра.
- **Контракт `Severity` без `INFO`, а `SEV`/`SEVERITY_ORDER` його мають** · 2026-11-23 · confirmed
  `z.enum(['CRITICAL','WARNING','SUGGESTION'])` у `vendor/shared/contracts/findings.ts`, тоді як `SEV` (vendor/ui tokens)
  і `SEVERITY_ORDER` містять `INFO`. Рядки за severity будуй по трьох рівнях контракту (`SEVERITY_LEVELS`), інакше типи
  `Record<Severity, …>` не зійдуться, а `INFO` ніколи не матиме знахідок.

- **`--info`/`--info-bg` у `@devdigest/ui` сірі, а не сині** · 2026-12-11 · confirmed
  Чипи ендпоінтів Blast Radius за планом мали бути `var(--info)` і вийшли сірими. Синій (як у дизайні) — `--accent-text`/
  `--accent-bg`; жовтий — `--warn`/`--warn-bg`. Доказ: `src/vendor/ui/styles.css:14-32`, `BlastSymbolGroup.tsx`, браузер.

- **UI-кит сам не проходить WCAG AA: `--text-muted` як текст, `--warn`/`--ok` у світлій темі, поля без фокуса** · 2026-12-13 · confirmed
  `--text-muted` дає 2.9-3.7:1 в обох темах (треба 4.5), `--warn` у світлій — 2.9-3.2, білий на `--accent` у темній — 3.7;
  `TextInput`/`SelectInput`/`Textarea` мають inline `outline: none`, `Modal`/`Drawer` не закриваються на Escape. Кит
  вендорений, тож фіча обирає інший токен або виносить питання власнику. Найтихіший текст, що проходить, —
  `--text-secondary`. Доказ: обчислено зі `src/vendor/ui/styles.css`; повна таблиця — `.claude/skills/ux-states-a11y/SKILL.md`.
  Update 2026-12-14: `--crit` на `--crit-bg` (червоний бейдж) у світлій темі теж не проходить: 4,27:1. Працює
  `color-mix(in srgb, var(--crit) 70%, var(--text-primary))` — 6,45:1 і більше в обох темах (`OVER_CAP_TEXT` у `ContextTab.tsx`).
  Update 2026-12-14 (Onboarding Tour): крапка `--warn` у бейджі на `--bg-hover` у світлій темі — 2,85:1 (для графіки треба 3);
  на `--bg-surface` — 3,05. `--text-secondary` і `--accent-text` пройшли на всій сторінці (мінімум 5,88:1, заміряно в браузері).

- **Глобальний `MutationCache.onError` тостить кожну помилку мутації, навіть показану в полі** · 2026-12-08 · confirmed
  Модалка «Import from URL» показувала причину під полем, а знизу ще з'являвся тост «Import failed». Мутація, що сама
  показує помилку на місці, ставить `meta: { ...INLINE_ERROR_META }` (`lib/mutation-errors.ts`), і `providers.tsx` тоді
  тост не показує. Імпорт файлом досі дає два тости (свій із причиною + глобальний «Import failed»): кандидат на той самий
  прапорець. Доказ: `usePreviewSkillUrlImport` у `lib/hooks/skills.ts`, тест у `lib/hooks/skills.test.tsx`, живий запуск.
  Update 2026-12-19: тест «тосту немає» має рендерити зі справжнім `MutationCache`, що показує тости (`Providers`, або
  `toastsMutationError` + `ToastProvider`); у `renderEval` такого кешу немає, тож відсутність тосту там нічого не доводить.
  Асерт на сам `meta` мутації рев'ю вважає тестом реалізації. Доказ: `RunEvalDialog.test.tsx`, `CaseEditor.test.tsx`.

- **Активний пункт сайдбару позначає `aria-current` наш `ShellLink`, а не вендорений `NavItem`** · 2026-12-19 · confirmed
  `vendor/ui/shell/NavItem.tsx` підсвічує активний пункт лише inline-стилем `var(--bg-hover)`. `aria-current="page"` ставить
  `components/app-shell/ShellLink.tsx` (через `isActiveNavHref`, те саме правило `activeKeyFor`), який `useShellContext`
  передає в shell як `Link`. Тести перевіряють `aria-current`; мок `next/link` має прокидати всі пропси.

## Tool & Library Notes
_Квірки залежностей, інструментів, версій, ОС._

- **`Markdown` з `@devdigest/ui` рендерить заголовки й списки без стилів** · 2026-12-08 · confirmed
  `# Title` виглядає як звичайний текст, у `- item` немає маркерів: Tailwind preflight скидає `h1–h3`/`ul`, а для `.dd-md`
  стилів немає. Стилізувати через власний клас-обгортку в `app/globals.css` (зразок — `.skill-preview`), не через `.dd-md`,
  щоб не змінити інші екрани. vitest це не ловить (`css: false`), лише браузер. Доказ: вкладка Preview у Skills Lab.

- **mermaid малює діаграму величезною й порожньою, коли в ОС увімкнено «зменшити рух»** · 2026-12-14 · confirmed
  viewBox 2202 x 5226 замість 290 x 288, коробки розміром із крихту. Кит у `prefers-reduced-motion` ставить
  `transition-duration: 0.01ms` на `*`, а `transition-property` типово `all`, тож зміна ширини `foreignObject` стає переходом і
  mermaid міряє старі 2000 x 2000. Виправлено правилом `transition: none` для `#dd-mermaid-*` і тимчасового `#ddd-mermaid-*` в
  `app/globals.css`. Те саме чекає будь-яку бібліотеку, що міряє одразу після зміни розміру. Тести (jsdom) цього не бачать.

- **Один відсутній імпорт кладе весь `next dev`, а не лише свій маршрут** · 2026-12-08 · confirmed
  `index.ts`-заглушка, що реекспортує неіснуючий файл (`AgentEditor/_components/SkillsTab`), дає 500 на `/`, `/skills` і
  будь-якій сторінці: «Module build failed … Failed to read source code from …». Перед перевіркою в браузері прогнати
  `pnpm typecheck` і знайти `TS2307`. Доказ: живий запуск M1 Skills Lab, 2026-12-08.

- **`left_click_drag` у вбудованому браузері не запускає нативний HTML5 drag-and-drop** · 2026-12-08 · confirmed
  Перетягування рядка у вкладці Skills агента нічого не змінило (`onDragStart` не викликався). Перевіряти так: у
  `javascript_tool` створити `new DataTransfer()` і послати `DragEvent` `dragstart`/`dragover`/`drop` з `bubbles: true`,
  `cancelable: true`; `dispatchEvent(dragover) === false` означає, що drop дозволено. Доказ: живий запуск M2, 2026-12-08.
  Update 2026-12-08: те саме з вибором файла — нативний діалог не керується. Імпорт перевіряли так: `new DataTransfer()`,
  `dt.items.add(new File([bytes], 'x.zip'))`, `input.files = dt.files`, `input.dispatchEvent(new Event('change', { bubbles: true }))`
  на прихованому `input[type=file]` меню Add Skill. Доказ: живий запуск M3.

- **Серверна сторінка з імпортом barrel `@devdigest/ui` падає 500: «Super expression must either be null or a function»** · 2026-12-08 · confirmed
  `settings/[section]/page.tsx` стала async-серверною (для `notFound()`) і брала `SETTINGS_SECTIONS` з `@devdigest/ui`: barrel
  тягне recharts у серверний рендер → 500 на всіх `/settings/*`. typecheck, lint і vitest зелені — ловить лише запит до
  сторінки (`curl` або браузер). У серверних файлах імпортувати модуль напряму (`@devdigest/ui/nav`), не barrel.

- **jsdom: у `File` немає `arrayBuffer()`, тож `fileToBase64` у тестах падає** · 2026-12-08 · confirmed
  Тест вибору файла (`fireEvent.change` з `new File(...)`) отримує `file.arrayBuffer is not a function`; у браузері метод є.
  У тест-файлі додати поліфіл `File.prototype.arrayBuffer` (через `Response`/`FileReader`) або перевести `lib/file-to-base64.ts`
  на `FileReader`. Доказ: `AddSkillButton.test.tsx` (M3).

- **Перший value-імпорт з `@devdigest/shared` кладе `next dev`: «Can't resolve './contracts/findings.js'»** · 2026-12-19 · confirmed
  До SPEC-04 клієнт брав з `@devdigest/shared` лише `import type` (стирається), тож barrel `vendor/shared/index.ts` із
  NodeNext-специфікаторами `./x.js` ніколи не бандлився. `EVAL_LIMITS` і Zod-схема `EvalExpectationInput` у рантаймі дали 500
  на `/eval` (і на всіх сторінках, що тягнуть ці модулі), а typecheck, lint і vitest були зелені. Фікс:
  `webpack.resolve.extensionAlias = { '.js': ['.ts', '.tsx', '.js'] }` у `client/next.config.mjs`. Після будь-якого нового
  value-імпорту з shared відкривати сторінку в `next dev`. Доказ: прогін SPEC-04, 2026-12-19.

- **`Button` з `@devdigest/ui` губить `onMouseEnter`/`onMouseLeave`, передані ззовні** · 2026-12-19 · confirmed
  Кіт ставить власні hover-обробники після `{...rest}`, тож свої перезаписуються; `onFocus`/`onBlur` працюють. Hover-логіку
  (підказка до `aria-disabled` кнопки) вішати на обгортку `span`. Доказ: `FindingCard.test.tsx` (SPEC-04, Task 14).

## Recurring Errors & Fixes
_Повторювані помилки + фікс._

## Session Notes
_Датовані підсумки сесій (`### YYYY-MM-DD`)._

### 2026-11-23
Фіча «лічильники severity» у `FindingsPanel` (`SeverityCounters`, `helpers.countBySeverity`, фільтр поруч з «Hide low
confidence»). Скіл `engineering-insights` сам не спрацював: блок `[engineering-insights]` у контексті не з'явився, INSIGHTS
читав вручну за `CLAUDE.md`. Знахідки: (1) контракт `Severity` має лише CRITICAL/WARNING/SUGGESTION, а `SEV` ще й INFO —
рядок лічильників будуємо по трьох; (2) dismissed-знахідки лишаються в списку (приглушені), тож лічильники рахують їх теж,
інакше число розійдеться зі списком, а `blockers` у шапці їх виключає; (3) лічильники беруть дані після «Hide low
confidence» і до фільтра severity — тоді вони завжди збігаються зі списком; (4) спека суперечить собі: P3 вимагає «0» для
порожнього рівня, а останній скріншот каже «рівень з нулем не показується» — зроблено «0» (формат із P1); (5) на Windows
без python — правки CRLF-файлів робив node-скриптом, що нормалізує `\r\n`.
Seeded demo-PR `acme/payments-api#482` має порожній diff (`clone_path: null`, фейковий sha): всі три агенти повертають
`approve`/100 і «diff is empty», хоча сід-рев'ю бачить hardcoded Stripe-ключ — це не показник якості агентів.

## Open Questions
_Що лишилось нез'ясованим (з датою й наступним кроком)._

- **Тонкі сторінки існують у двох формах** · 2026-12-07 · open
  `settings` читає параметри через `useParams` у view, а `pulls`, `pulls/[number]`, `agents/[id]` — `await params` у серверній
  сторінці й пропси. Наступний крок: обрати одну форму й записати в `client/CLAUDE.md`.
  Update 2026-12-08: `settings/[section]/page.tsx` тепер теж `await params` (перевіряє секцію й дає `notFound()`), а view
  далі читає `useParams`. Серверна форма має пастку з barrel `@devdigest/ui` (див. Tool & Library Notes).

- **`RunStatus` повторно викликає `onDone` на кожен ререндер після закриття потоку** · 2026-12-07 · open
  Повтор заодно маскує гонку: запит рев'ю не опитується, тож одне оновлення може не застати рев'ю, записане одразу після
  закриття SSE. Наступний крок: скидати `wasRunning` і вирішити, як закрити гонку (коротке опитування чи подія від сервера).

- **Рівень без знахідок: показувати «0» чи ховати?** · 2026-11-23 · open
  ТЗ «severity counters» суперечить собі: P1/P3 — формат з трьома рівнями й «0», а останній скріншот — «рівень з нулем не
  показується». Зараз показуємо `0`. Наступний крок: уточнити в ментора; якщо ховати — фільтр у `SeverityCounters.tsx`.
  Update 2026-12-08: `SeverityCounters.tsx` більше немає; «0» тепер показують чипи `FindingsFilterBar` (як у дизайні).
