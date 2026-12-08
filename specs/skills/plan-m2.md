# Skills Lab — план реалізації M2 (скіли в редакторі агента)

> **Для агентів-виконавців:** обов'язковий суб-скіл — superpowers:subagent-driven-development (рекомендовано) або superpowers:executing-plans; виконувати по задачах. Кроки — чекбокси `- [ ]`.

**Мета:** вкладка **Skills** у редакторі агента: прив'язати скіли, змінити порядок (перетягуванням і ↑/↓), вимкнути скіл для цього агента, відв'язати. Плюс лічильники «агенти ↔ скіли» з `agent_skills` і перевірений блок скілів у трасі прогону.

**Архітектура:** серверний API вже є в модулі `agents`: `GET/POST /agents/:id/skills`, `skill_count` у списку агентів, `run-executor.loadSkillBlocks`. M2 узгоджує контракти з тим, що сервер уже повертає. Тести фіксують поведінку API й збірки промпта, а лог завантаження скілів винесено в чисту функцію. Клієнт отримує хуки `useAgentSkills`/`useSetAgentSkills` з оптимістичним оновленням і компонент `SkillsTab` замість заглушки. Назви, тип, `enabled` і body скілів беруться з `useSkills()` (з'єднання на клієнті), нового ендпоінта немає.

**Стек:** Fastify 5 · Drizzle · Zod · vitest + testcontainers (server) · Next.js 15 · TanStack Query v5 · next-intl · vitest + Testing Library (client).

**Специфікація:** [spec.md](spec.md) FR-4, FR-20, FR-21, FR-22, §7, §9 · [ui.md](ui.md) §10. M1 — [plan.md](plan.md).

## Глобальні обмеження
- Перед стартом прочитати `INSIGHTS.md` (корінь, `server/`, `client/`). Підключити скіли `onion-architecture`, `frontend-ui-architecture`, `react-testing-library`.
- `vendor/shared` — однакові правки в обох копіях. `node scripts/check-shared-sync.mjs` зелений, після правки `knowledge.ts` — `--update-baseline` (файл у списку відомих розбіжностей).
- У промпт ідуть лише скіли з `link.enabled && skill.enabled`, у порядку `order`, один блок на скіл (FR-22, наявна поведінка — не змінювати).
- Лічильники (`skill_count` агента, `agent_count` скіла) рахуються з `agent_skills` запитом і не зберігаються (FR-4). `skill_count` — усі лінки агента, включно з вимкненими.
- Порядок = позиція в списку, переданому в `POST /agents/:id/skills` з `{ links: [{ skill_id, enabled }] }`. Максимум 100 лінків (уже в `SetSkillsBody`).
- **Рішення щодо специфікації:** FR-20 називає `PUT /agents/:id/skills`. Залишаємо наявний `POST` з `links`: він уже робить повну заміну, а вводити другий шлях до того самого немає сенсу. У Task 6 виправити рядок у spec.md.
- **Рішення щодо UI:** замість поповера «Link skill» (ui.md §10) — секція **Available skills** під списком, з фільтром і кнопкою **Link** на кожному скілі. Так уже описано в наявних текстах `agents.json` (`availableTitle`, `filterPlaceholder`, `noneLinked: "… Link one below."`). У Task 6 оновити ui.md §10.
- Збереження миттєве: кожна дія (перемістити, перемкнути, відв'язати, прив'язати) надсилає повний список. Оптимістичне оновлення, при помилці — відкат і toast.
- Токени: `estimateTokens` з `lib/estimate-tokens.ts` (≈ 4 символи на токен), як у редакторі скіла й у трасі.
- Видимі тексти — `client/messages/en/agents.json` (`skills.*`), JSON у LF.
- Тести компонентів мокають модулі хуків (домовленість проєкту) і питають елементи за ролями. `getByTestId`, `act()` і моки власних компонентів не використовуються.
- Сервер: `check-layers.mjs` і `pnpm lint` — нуль нових порушень. Клієнт: `pnpm lint`, `pnpm typecheck` (мінус помилка `skill_count` і заготовка M3 `ImportSkillModal`).
- Комітити лише якщо користувач підтвердив коміти по задачах.

## Фокус рев'ю
1. **Скіл видалено, а вкладка агента ще має старий список лінків** (кеш до refetch) → рядок цього скіла просто не показується, вкладка не падає. Тест — Task 3 (`joinLinks`).
2. **Дві дії швидко поспіль, до відповіді сервера** (↓, потім ще ↓) → друга мутація будує список з оптимістичного стану, на сервер останнім іде порядок після обох рухів. Тест — Task 4.
3. **POST падає** (мережа, 404 на скіл, видалений в іншій вкладці) → список повертається до стану до дії, toast `skills.saveFailed`. Тест — Tasks 4, 5.
4. **Лінк увімкнений, але скіл вимкнений на сторінці Skills** → рядок приглушений з підписом `globallyDisabled`, не входить ні в «N of M linked enabled», ні в суму токенів, а в промпт не йде. Тести — Tasks 2, 3, 5.
5. **Агент без лінків і workspace без скілів** → `noneLinked` і `noSkills` з посиланням «Manage skills» на `/skills`; коли прив'язано все — `noneAvailable`. Тест — Task 5.

---

### Task 1: Контракти лінків і лічильника

**Files:**
- Modify: `server/src/vendor/shared/contracts/knowledge.ts` і `client/src/vendor/shared/contracts/knowledge.ts` (ідентично)
- Modify: `server/src/modules/agents/service.ts` — тип повернення `list` → `AgentListItem[]`
- Modify: `client/src/lib/hooks/agents.ts` — `useAgents` → `AgentListItem[]`
- Test: `server/test/contracts.test.ts` (блок `agent skill contracts`)

**Interfaces:**
- Produces:
  - `AgentSkillLink = { agent_id: string; skill_id: string; order: number; enabled: boolean }`. Додається `enabled`, сервер його вже повертає.
  - `AgentListItem = Agent.extend({ skill_count: z.number().int() })`
  - `SetAgentSkillsInput = { links: { skill_id: string; enabled: boolean }[] }`

- [ ] **Step 1: Тест контрактів (падає).**
  - `AgentSkillLink.parse({ agent_id: 'a', skill_id: 's', order: 0, enabled: false }).enabled === false`;
  - `AgentSkillLink.safeParse({ agent_id: 'a', skill_id: 's', order: 0 }).success === false`;
  - `AgentListItem.parse({ ...agent, skill_count: 4 }).skill_count === 4`;
  - `SetAgentSkillsInput.parse({ links: [{ skill_id: 's', enabled: true }] })` проходить.
- [ ] **Step 2:** `cd server && pnpm exec vitest run test/contracts.test.ts` → FAIL (`AgentListItem` не існує).
- [ ] **Step 3:** Додати схеми в обидві копії. `pnpm typecheck` у `server` і `client`: зникають обидві помилки `skill_count` (`AgentsListView.tsx:89`, `AgentEditorView.tsx:87`). `node scripts/check-shared-sync.mjs --update-baseline`, потім без прапорця → зелено.
- [ ] **Step 4:** Тест контрактів → PASS. `AgentCard.test.tsx` → PASS.
- [ ] **Step 5: Commit** `feat(agents): link enabled and skill_count in shared contracts`

### Task 2: API лінків і лог збірки промпта, зафіксовані тестами

**Files:**
- Create: `server/test/agents-skills.it.test.ts`
- Modify: `server/src/modules/reviews/helpers.ts` — нова чиста функція `skillLoadSummary`
- Modify: `server/src/modules/reviews/run-executor.ts:147-166` — `loadSkillBlocks` будує лог через `skillLoadSummary`
- Test: `server/test/reviews-helpers.test.ts` (дописати)

**Interfaces:**
- Consumes: `activeSkills`, `formatSkillBlock` (`reviews/helpers.ts`).
- Produces: `skillLoadSummary(links: { enabled: boolean; skill: { name: string; version: number; enabled: boolean } }[], tokens: number): { message: string; skipped: string[] }`. Повідомлення — рівно той рядок, що зараз пише `loadSkillBlocks`: `Skills: {a} of {n} loaded — name vX, … (+{tokens} tokens); skipped: name (off for this agent), name (skill disabled)`. Для порожнього списку — `Skills: none linked to this agent`.

- [ ] **Step 1: Тести `reviews-helpers` (падають).**
  - `activeSkills` зберігає порядок і відкидає лінк з `enabled: false` та скіл з `enabled: false`;
  - `skillLoadSummary([a(on, skill on), b(off), c(on, skill off)], 120)`:
    - `message === 'Skills: 1 of 3 loaded — a v1 (+120 tokens); skipped: b (off for this agent), c (skill disabled)'`;
    - `skipped` — два рядки;
  - `skillLoadSummary([], 0).message === 'Skills: none linked to this agent'`.
- [ ] **Step 2: Інтеграційні тести `agents-skills.it.test.ts`** на реальному Postgres (як `skills-routes.it.test.ts`: `startPg`, `seed`, `buildApp`, скіли створюються через `POST /skills`):
  - `POST /agents/:id/skills { links: [s2 on, s1 off] }` → відповідь і `GET` дають `[{ skill_id: s2, order: 0, enabled: true }, { skill_id: s1, order: 1, enabled: false }]`;
  - повторний POST з іншим порядком повністю замінює набір;
  - той самий `skill_id` двічі → 422; невідомий uuid → 404 з `details.skill_ids`; невідомий агент → 404;
  - `GET /agents` — у цього агента `skill_count: 2` (вимкнений лінк теж рахується); `GET /skills/:s1` → `agents` містить агента;
  - `DELETE /skills/:s1` → `GET /agents/:id/skills` лишає тільки s2, `skill_count: 1`.
- [ ] **Step 3:** `pnpm exec vitest run test/reviews-helpers.test.ts test/agents-skills.it.test.ts` → helpers FAIL (функції немає). Інтеграційні тести мають пройти одразу, бо фіксують наявну поведінку. Якщо котрийсь падає — це баг: записати й виправити в цій задачі.
- [ ] **Step 4:** Реалізувати `skillLoadSummary` у `helpers.ts`. `loadSkillBlocks` викликає її (рахування токенів лишається в executor) і пише `runLog.info(message, { skills, skipped, tokens })`, як зараз.
- [ ] **Step 5:** Тести → PASS. `pnpm typecheck`, `pnpm lint`, `check-layers.mjs` → 0 нових.
- [ ] **Step 6: Commit** `test(agents): pin skill links API and prompt skill log`

### Task 3: Чисті хелпери вкладки

**Files:**
- Modify: `client/src/app/agents/[id]/_components/AgentEditor/_components/SkillsTab/helpers.ts` (`moveItem` лишається)
- Create: `…/SkillsTab/helpers.test.ts`

**Interfaces:**
- Consumes: `AgentSkillLink`, `SkillListItem` (Task 1), `estimateTokens`.
- Produces:
  - `type LinkedRow = { skill: SkillListItem; enabled: boolean }` (`enabled` — лінка)
  - `joinLinks(links: AgentSkillLink[], skills: SkillListItem[]): LinkedRow[]` — за `order`; лінк без скіла в `skills` пропускається
  - `isActive(row: LinkedRow): boolean` — `row.enabled && row.skill.enabled`
  - `activeTokens(rows: LinkedRow[]): number` — сума `estimateTokens(skill.body)` активних
  - `toLinksInput(rows: LinkedRow[]): SetAgentSkillsInput["links"]`
  - `availableSkills(skills: SkillListItem[], rows: LinkedRow[], query: string): SkillListItem[]` — ще не прив'язані; фільтр за name / description / type без урахування регістру, з `trim`

- [ ] **Step 1: Тести (падають).**
  - `joinLinks` сортує за `order` і пропускає лінк на відсутній скіл;
  - `isActive` хибне для вимкненого лінка і для вимкненого скіла;
  - `activeTokens` для `[body 'x'×40 активний, body 'y'×400 зі скілом вимкненим]` дає `10`;
  - `toLinksInput` зберігає порядок і `enabled`;
  - `availableSkills` прибирає прив'язані, а `query ' EDGE '` знаходить `edge-cases`.
- [ ] **Step 2:** `pnpm exec vitest run src/app/agents` → FAIL.
- [ ] **Step 3:** Реалізувати функції в `helpers.ts`.
- [ ] **Step 4:** Тести → PASS.
- [ ] **Step 5: Commit** `feat(agents): helpers for the agent skills tab`

### Task 4: Хуки лінків з оптимістичним оновленням

**Files:**
- Modify: `client/src/lib/hooks/agents.ts`
- Modify: `client/src/lib/hooks/query-keys.ts` — `skillAll: () => ["skill"] as const` (префікс деталей усіх скілів) + рядок у `query-keys.test.ts`
- Create: `client/src/lib/hooks/agents-skills.test.tsx` (справжній `QueryClient`, `fetch` застаблено, як у `skills.test.tsx`)

**Interfaces:**
- Consumes: `queryKeys.agentSkills(id)`, `queryKeys.agents()`, `queryKeys.skills()`, `AgentSkillLink`, `SetAgentSkillsInput`.
- Produces:
  - `useAgentSkills(agentId: string | null | undefined)` → `useQuery<AgentSkillLink[]>`, `GET /agents/:id/skills`
  - `useSetAgentSkills()` → `useMutation<AgentSkillLink[], ApiError, { agentId: string; links: SetAgentSkillsInput["links"] }>`, `POST /agents/:id/skills` з `{ links }`.
    - `onMutate`: `cancelQueries`, знімок, `setQueryData(agentSkills(id), links → AgentSkillLink[] з order = індекс)`;
    - `onError`: відкат знімка;
    - `onSettled`: інвалідація `agentSkills(id)`, `agents()`, `skills()` і `skillAll()` — на сторінці скіла лічильник агентів і список «Agents using this skill».

- [ ] **Step 1: Тести (падають).**
  - Поки POST «на воротах»: кеш `agentSkills('a1')` вже має новий порядок. Після помилки 500 кеш повертається до початкового.
  - Дві мутації поспіль, друга будує `links` з кешу після першої: тіло другого POST — порядок після обох змін.
  - Після успіху повторно запитуються `GET /agents` і `GET /skills`; лічильник викликів у стабі — по 2.
- [ ] **Step 2:** `pnpm exec vitest run src/lib/hooks` → FAIL.
- [ ] **Step 3:** Реалізувати хуки.
- [ ] **Step 4:** Тести → PASS. Перевірити, що тест відкату падає, якщо прибрати `onError` (той самий прийом, що в `skills.test.tsx`).
- [ ] **Step 5: Commit** `feat(agents): agent skill link hooks with optimistic save`

### Task 5: Компонент `SkillsTab`

**Files:**
- Modify: `…/AgentEditor/_components/SkillsTab/SkillsTab.tsx` (замінює заглушку)
- Create: `…/SkillsTab/styles.ts`
- Create: `…/SkillsTab/_components/LinkedSkillRow/{LinkedSkillRow.tsx,index.ts}`
- Create: `…/SkillsTab/_components/AvailableSkills/{AvailableSkills.tsx,index.ts}`
- Modify: `…/SkillsTab/SkillsTab.test.tsx` (замінює тест заглушки)
- Modify: `client/messages/en/agents.json` — додати `skills.activeTokens` `"{count} tokens active"`, `skills.saveFailed` `"Could not save this agent's skills."`, `skills.dragHandle` `"Drag {name}"`; прибрати `skills.comingSoon`

**Interfaces:**
- Consumes: `useAgentSkills`, `useSetAgentSkills` (Task 4), `useSkills` (`lib/hooks/skills`), хелпери Task 3, `moveItem`, `SkillTypeBadge`, `Toggle`, `Button`, `EmptyState`, `ErrorState`, `Skeleton` (`@devdigest/ui`), `useToast`.
- Produces: `SkillsTab({ agent }: { agent: Agent })`, сигнатуру не змінювати — `AgentEditor.tsx` вже так її викликає.
  - `LinkedSkillRow({ row, index, count, onMove(to: number), onToggle(on: boolean), onRemove, dragProps })`
  - `AvailableSkills({ skills, onLink(skill) })`

Розмітка й поведінка:
- **Шапка:** `skills.title` і `enabledCount` у формі «{enabled} of {linked} linked enabled». `enabled` — кількість `isActive`.
- **Список прив'язаних** — `<ol aria-label={linkedTitle}>`. Рядок містить:
  - ручку з `draggable` і `aria-label dragHandle`;
  - кнопки ↑/↓ (`aria-label moveUp`/`moveDown` з назвою; на краях `disabled`);
  - назву (mono) і `SkillTypeBadge`;
  - `Toggle` (`aria-label toggle`);
  - кнопку відв'язування (`aria-label unlink`).

  Якщо скіл вимкнений глобально, рядок приглушений і має підпис `globallyDisabled`. Перетягування — нативне HTML5 (`onDragStart` запам'ятовує індекс, `onDragOver` → `preventDefault`, `onDrop` → `moveItem(from, to)`).
- **Під списком:** `orderHint` і `activeTokens`.
- **Available skills:** заголовок, `TextInput` з прихованою label = `filterPlaceholder`, `<ul>`; у рядку — назва, тип, кнопка **Link**. Новий лінк додається в кінець, увімкнений. Якщо доступних немає — `noneAvailable`.
- **Стани:**
  - завантаження → `Skeleton`;
  - помилка → `ErrorState loadError` з Retry;
  - у workspace немає скілів → `EmptyState noSkills` з кнопкою `manageSkills` → `/skills`;
  - немає лінків → `noneLinked`.
- **Кожна дія** = `setSkills.mutate({ agentId, links: toLinksInput(next) }, { onError: () => toast.error(t("skills.saveFailed")) })`. Список рендериться з кешу, оптимізм дає хук.

- [ ] **Step 1: Тести (падають).** Моки: `@/lib/hooks/agents` (`useAgentSkills`, `useSetAgentSkills`), `@/lib/hooks/skills` (`useSkills`), `next/navigation`. Фікстури — `@/test/skills-fixtures` (s1 `pr-quality-rubric` увімкнений, s2 `secret-leakage-gate` увімкнений, s3 `phantom-api-gate` вимкнений глобально). Лінки за замовчуванням: `[s1 on (order 0), s3 on (order 1)]`.
  1. «показує прив'язані за порядком і рахує лише активні». Перевірки:
     - елементи `getByRole("list", { name: "Linked" })` в порядку лінків;
     - рядок s3 має `disabled on Skills page`;
     - є текст `1 of 2 linked enabled`;
     - `{n} tokens active` дорівнює `estimateTokens(s1.body)`.
  2. «↑/↓, перемикач і Unlink зберігають повний список». Перевірки:
     - `Move pr-quality-rubric up` — `disabled`;
     - `Move pr-quality-rubric down` → `mutate` з `{ agentId: "a1", links: [s3 on, s1 on] }`;
     - `Use phantom-api-gate for this agent` → лінк s3 `enabled: false`;
     - `Unlink pr-quality-rubric` → у списку лишається тільки s3.
  3. «перетягування рядка міняє порядок»: `fireEvent.dragStart` на ручці s1, `dragOver` і `drop` на рядку s3 → `links` з s3 першим.
  4. «Available: фільтр і Link додають у кінець» (тут прив'язано лише s1, тож доступні s2 і s3). Перевірки:
     - фільтр `secret` лишає `secret-leakage-gate` і ховає `phantom-api-gate`;
     - `Link` → `links: [...наявні, { skill_id: "s2", enabled: true }]`;
     - коли прив'язано все, видно `noneAvailable`.
  5. «порожній workspace і помилка збереження». Перевірки:
     - `useSkills` повертає `[]` → видно `noSkills`, кнопка `Manage skills` → `push("/skills")`;
     - `mutate` викликає `onError` → toast `Could not save this agent's skills.`
- [ ] **Step 2:** `pnpm exec vitest run "src/app/agents"` → FAIL.
- [ ] **Step 3:** Реалізувати компоненти, стилі (у `styles.ts`, без великих inline-об'єктів) і тексти.
- [ ] **Step 4:** Тести → PASS. `AgentEditor.test.tsx` → PASS. `pnpm lint`, `pnpm typecheck` → лише помилка заготовки M3.
- [ ] **Step 5: Commit** `feat(agents): skills tab in the agent editor`

### Task 6: Документи і ручна перевірка

**Files:**
- Modify: `specs/skills/spec.md` FR-20: `PUT` → `POST … { links }`, «Link skill» → секція Available skills
- Modify: `specs/skills/ui.md` §10 — те саме
- Modify (через skill `engineering-insights`): `client/INSIGHTS.md`, `server/INSIGHTS.md` — лише якщо є суттєве нове

- [ ] **Step 1:** Оновити рядки специфікації (лише FR-20 і ui.md §10).
- [ ] **Step 2: Повні прогони.**
  - `cd server && pnpm test`: нових падінь немає, базові 8 Windows-тестів відомі;
  - `cd client && pnpm test`;
  - обидва `pnpm lint` і `pnpm typecheck`, `check-layers.mjs`, `check-shared-sync.mjs`.
- [ ] **Step 3: Живий сценарій** у вбудованому браузері (dev-стек користувача, :3000/:3001):
  1. Агент «Test Quality Reviewer» → вкладка Skills. Прив'язати 4 скіли тестової якості, якщо їх немає.
  2. Перетягнути `flaky-tests` нагору. ↓ на іншому. Вимкнути один лінк.
  3. Перезавантажити сторінку: порядок і перемикач збереглись.
  4. На картці агента видно `4 skills`. На `/skills` у `edge-cases` у Stats → Used by є цей агент.
  5. Повернути стан агента як був.
- [ ] **Step 4:** Записати в журнал `.superpowers/sdd/plan/progress.md` підсумок і відхилення.
- [ ] **Step 5: Commit** `docs(skills): M2 decisions in spec and ui contract`

Перевірку блоку в трасі на справжньому прогоні (FR-22, §9 «увімкнений скіл видно в трасі») залишено на M4: для неї потрібен LLM-прогін контрольного експерименту. M2 фіксує поведінку тестами Task 2. Сам блок «Skills (dynamic)» з лічильником токенів у трасі вже є (`TraceBody` → `PromptBlock`).
