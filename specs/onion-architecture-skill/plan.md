# План скіла `onion-architecture`

Статус: погоджено 2026-12-07, реалізовано в `.claude/skills/onion-architecture/` · чернетка від 2026-12-06

> Оновлення 2026-12-07: поки план погоджувався, у `server/` з'явились ESLint-межі (`eslint.config.mjs`), `src/container.ts`,
> `platform/ports.ts`, сервіси й репозиторії в `pulls`/`settings`/`workspace`. Розділ 2 описує стан на 2026-12-06; актуальний
> перелік відступів — `node .claude/skills/onion-architecture/scripts/check-layers.mjs --all`. Скрипт не дублює правила ESLint.
> Перевірений список джерел — `.claude/skills/onion-architecture/references/sources.md` (усі відповідають 200).
Мета: скіл у `.claude/skills/onion-architecture/`, який змушує агента писати backend-код (`server/`, `reviewer-core/`)
за Onion Architecture і перевіряє це інструментом, а не лише текстом.

## 1. Що ми використовуємо на бекенді

| Інструмент | Де | Роль в «цибулі» |
|---|---|---|
| Fastify 5 (+ helmet, cors, rate-limit, `fastify-sse-v2`, `@fastify/autoload`) | `server/src/app.ts`, `modules/*/routes.ts` | Presentation (зовнішнє кільце) |
| Zod + `fastify-type-provider-zod` | `vendor/shared`, `routes.ts` | Контракти на межі (DTO), не доменна модель |
| Drizzle ORM + `postgres` + pgvector, drizzle-kit | `db/`, `modules/*/repository.ts` | Infrastructure (persistence) |
| Octokit, simple-git, ripgrep, ast-grep, tiktoken, OpenAI/Anthropic SDK | `adapters/*` | Infrastructure (зовнішні сервіси) |
| Порти `LLMProvider`, `GitHubClient`, `GitClient`, `CodeIndex`, `Embedder`, `SecretsProvider` | `vendor/shared/adapters.ts` | Application ports (інтерфейси) |
| Саморобний DI-контейнер | `platform/container.ts` | Composition root |
| `reviewer-core` (чиста логіка рев'ю) | окремий пакет | Domain / application core |
| dependency-cruiser 17 (вже в `dependencies`) | `adapters/depgraph` | Можна перевикористати для перевірки шарів |
| vitest + testcontainers | `test/` | Unit = ядро з моками портів; `*.it.test.ts` = infrastructure |

## 2. Як код зараз співвідноситься з Onion (перевірено grep'ом)

Що вже добре: зовнішні сервіси за портами; моки в `adapters/mocks.ts`; контейнер — єдине місце `new` для адаптерів;
`reviewer-core` без БД/FS/GitHub; модуль = Fastify-плагін.

Розриви, які скіл має закривати:

1. **Сервіси отримують увесь `Container`** (service locator): `agents`, `repos`, `reviews`, `repo-intel` — `constructor(private container: Container)`.
2. **Немає портів для репозиторіїв**: `AgentsService` робить `new AgentsRepository(container.db)`; контейнер віддає конкретні класи.
3. **Drizzle поза infrastructure**: імпорти `drizzle-orm`/`db/schema` у `pulls/routes.ts`, `polling/routes.ts`, `settings/routes.ts`,
   `workspace/routes.ts`, `reviews/run-executor.ts`, `reviews/diff-loader.ts`, `repos/helpers.ts`, `settings/feature-models.ts`.
4. **Логіка в routes**: `pulls` (342 рядки), `polling`, `settings`, `workspace` не мають `service.ts`.
5. **Модулі імпортують адаптери напряму**: `repo-intel/service.ts` → `adapters/astgrep`, `adapters/codeindex/extract`; `reviews/diff-loader.ts` → `adapters/git/diff-parser`.
6. **Рядки БД протікають назовні**: репозиторії повертають `AgentRow` з `db/rows.ts`, мапінг у DTO — в сервісі.
7. **Крос-модульний імпорт**: `repos/service.ts` → `../repo-intel/constants`.
8. **SDK у ядрі**: `reviewer-core/src/llm/openrouter.ts` та `llm/structured.ts` імпортують `openai`.
9. **Жодної автоматичної перевірки меж**: немає `.dependency-cruiser.*`, ESLint, CI-кроку.

## 3. Цільова модель шарів (що скіл вважатиме правильним)

Залежності тільки всередину: `presentation → application → domain`; `infrastructure → application/domain`; composition root бачить усе.

| Кільце | Файли в `modules/<name>/` | Можна імпортувати | Не можна |
|---|---|---|---|
| Domain | `domain.ts` (або `domain/`): типи сутностей, інваріанти, чисті функції | лише інший domain, `reviewer-core`, типи з `@devdigest/shared` | fastify, drizzle, `db/`, `adapters/`, `platform/container`, SDK |
| Application | `service.ts`, `ports.ts` (інтерфейси репозиторіїв і зовнішніх сервісів) | domain, порти, `platform/errors` | fastify, drizzle, `db/`, `adapters/`, `Container` |
| Infrastructure | `repository.ts` (Drizzle, реалізує порт), `adapters/*`, `db/*` | application ports, domain, свої бібліотеки | `routes.ts`, чужі модулі |
| Presentation | `routes.ts` (Fastify-плагін, Zod-схеми, HTTP-мапінг помилок) | application (сервіс), `@devdigest/shared`, `_shared` | drizzle, `db/`, `adapters/`, repository |
| Composition root | `platform/container.ts`, `app.ts`, `modules/index.ts` | все | — |

Пропозиція (моє рішення, можна змінити): лишаємо пласкі файли з ролями в назві (`routes/service/repository`) і додаємо
`domain.ts` + `ports.ts`, а не чотири підпапки на модуль — це збігається з наявною конвенцією `server/CLAUDE.md`.

## 4. Практики під кожен інструмент (зміст скіла)

**Fastify**
- Плагін модуля — тонкий: схема → виклик сервісу → відповідь. Жодних запитів до БД і бізнес-розгалужень у хендлері.
- Залежності плагін отримує через options/декоратор від composition root; інкапсуляція плагінів = межа модуля.
- Помилки: сервіс кидає `AppError` (доменні/прикладні), HTTP-статус визначає лише error handler.
- `FastifyRequest`/`FastifyReply` не перетинають межу presentation (у сервіс ідуть прості значення: `workspaceId`, `userId`, input).

**Zod**
- Zod-схеми — контракт межі (parse once at the edge). Сервіс приймає вже типізований input.
- Доменні типи не виводяться з HTTP-схем; `@devdigest/shared` — DTO, мапінг domain ↔ DTO живе в presentation/application.

**Drizzle / Postgres**
- `drizzle-orm` і `db/schema` імпортуються лише з `repository.ts` і `db/`.
- Репозиторій реалізує інтерфейс із `ports.ts` і повертає доменні типи, не `$inferSelect`-рядки.
- Транзакцію відкриває сервіс через порт (unit of work / `transaction(fn)`), а не кожен метод репозиторію і не route.
- Схема таблиць ≠ доменна модель; міграції — як у `.claude/rules/migrations.md`.

**DI-контейнер**
- `Container` — composition root, а не service locator: сервіс оголошує у конструкторі вузький набір портів
  (`{ agents: AgentsRepo; llm: LLMResolver }`), контейнер їх збирає.
- `new <Adapter>` / `new <Repository>` дозволені лише в `platform/container.ts`.
- Тести підміняють порти через `ContainerOverrides` або напряму в конструкторі сервісу.

**Адаптери та `reviewer-core`**
- Новий зовнішній сервіс = порт (інтерфейс) + адаптер у `adapters/` + мок у `adapters/mocks.ts` + геттер у контейнері.
- Чисті функції (як `parseUnifiedDiff`, `extractEndpoints`), потрібні сервісам, виносяться з `adapters/` у domain модуля.
- `reviewer-core` лишається ядром: без БД/FS/GitHub; SDK-клієнт `openrouter` — кандидат на винесення за порт `LLMProvider`.

**Тести**
- Domain і application — hermetic unit-тести з моками портів (без Docker).
- Repository — лише `*.it.test.ts` на реальному Postgres. Routes — `app.inject` з підміненими портами.

## 5. Структура скіла

```
.claude/skills/onion-architecture/
  SKILL.md                    # ≤ ~150 рядків: правило залежностей, таблиця шарів, чек-лист, red flags
  references/
    layers.md                 # таблиця з п.3 + «куди покласти цей код» (decision table)
    tooling.md                # практики з п.4 по інструментах, по одному прикладу good/bad з нашого коду
    migration.md              # як переводити наявний модуль (порядок кроків, на прикладі agents)
    sources.md                # посилання з п.8
  scripts/
    check-layers.mjs          # запускає dependency-cruiser з правилами шарів, друкує порушення
  depcruise.onion.cjs         # правила forbidden (domain↛infra, routes↛drizzle, modules↛adapters, cross-module)
```

Frontmatter:
- `name: onion-architecture`
- `description`: лише тригери, «Use when…»: створення/зміна файлів у `server/src/modules/**`, `server/src/adapters/**`,
  `server/src/platform/**`, `reviewer-core/src/**`; нова фіча/ендпоінт/репозиторій/адаптер; рев'ю backend-коду; симптоми —
  імпорт `drizzle-orm` у routes/service, `new *Repository` поза контейнером, сервіс приймає `Container`.

Тіло `SKILL.md` (у такому порядку): одне правило залежностей → таблиця шарів → «перед тим як писати код» (визнач кільце
кожного нового файлу) → «після» (`node .claude/skills/onion-architecture/scripts/check-layers.mjs`, нуль нових порушень) →
таблиця раціоналізацій («це лише один запит у route», «так швидше», «модуль маленький») → red flags → посилання на references.

## 6. Як скіл «форсить», а не радить

1. **Механічна перевірка** — `depcruise.onion.cjs` + скрипт; правила з п.3 як `forbidden`. Наявні порушення з п.2 йдуть у
   baseline (`--ignore-known`), тож ламає лише нове — «храповик».
2. **CI** — крок у `.github/workflows/server-unit.yml` (окремий PR після погодження).
3. **Hook (опційно)** — PostToolUse на Write/Edit у `server/src/**`, що запускає перевірку і повертає порушення агенту.
4. **Текст скіла** — заборони + таблиця раціоналізацій для того, що інструмент не ловить (логіка в route, анемічний сервіс).
5. Рядок у `server/CLAUDE.md` та `reviewer-core/CLAUDE.md` + запис у каталозі `.claude/skills/README.md`.

## 7. Кроки реалізації

1. **Baseline-тести (RED)**: 3–4 сценарії субагентам без скіла — «додай ендпоінт у `pulls`», «додай новий модуль з таблицею»,
   «додай адаптер Slack», «швидкий фікс у route під тиском часу». Зафіксувати, які межі порушено і якими словами виправдано.
2. Написати `depcruise.onion.cjs`, прогнати на `server/src`, зберегти baseline, звірити з п.2.
3. Написати `SKILL.md` + `references/*` під зафіксовані провали (GREEN), прогнати ті самі сценарії зі скілом.
4. Закрити нові лазівки (REFACTOR), повторити.
5. Підключити: каталог скілів, CLAUDE.md пакетів, (опційно) hook і CI.
6. Окремо, не в межах скіла: міграція наявних модулів за `references/migration.md` (почати з `agents`, потім `pulls`).

Поза обсягом: `client/`, `e2e/`, переписування наявних модулів, зміни у `vendor/shared` і міграціях.

## 8. Джерела

Позначка † — URL узято з пам'яті, у цій сесії пошуком не підтверджений; перевірити перед записом у `sources.md`.

**Onion Architecture — першоджерела та огляди**
- Jeffrey Palermo, The Onion Architecture: part 1 — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/
- Jeffrey Palermo, part 2 — https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/
- Jeffrey Palermo, тег серії (зокрема part 4, «After Four Years») — https://jeffreypalermo.com/tag/onion-architecture
- Herberto Graça, Onion Architecture — https://herbertograca.com/2017/09/21/onion-architecture/
- Herberto Graça, DDD, Hexagonal, Onion, Clean, CQRS… How I put it all together — https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/
- Allegro Tech, Onion Architecture — https://blog.allegro.tech/2023/02/onion-architecture.html
- NDepend, Onion Architecture layers — https://blog.ndepend.com/onion-architecture-layers/
- Basic Rules for effective Onion Architecture — https://medium.com/layhill-l-tech/basic-rules-for-effective-onion-architecture-a32af1f3b469
- Robert C. Martin, The Clean Architecture † — https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html
- Alistair Cockburn, Hexagonal Architecture † — https://alistair.cockburn.us/hexagonal-architecture/

**TypeScript / Node.js**
- Remo Jansen, Onion architecture in Node.js with TypeScript and InversifyJS — https://dev.to/remojansen/implementing-the-onion-architecture-in-nodejs-with-typescript-and-inversifyjs-10ad
- Remo Jansen, Enforce clean architecture with fresh-onion — https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi
- Khalil Stemmler, Clean Node.js Architecture — https://khalilstemmler.com/articles/enterprise-typescript-nodejs/clean-nodejs-architecture/
- Sairyss, Domain-Driven Hexagon † — https://github.com/Sairyss/domain-driven-hexagon

**Fastify**
- The hitchhiker's guide to plugins — https://fastify.dev/docs/latest/Guides/Plugins-Guide/
- Encapsulation — https://fastify.dev/docs/latest/Reference/Encapsulation/
- Decorators † — https://fastify.dev/docs/latest/Reference/Decorators/
- `@fastify/awilix` (DI-плагін, як орієнтир) — https://www.npmjs.com/package/@fastify/awilix
- Snyk, Fastify plugins for backend Node.js API — https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/

**Drizzle / репозиторії / транзакції**
- Sentry, Atomic repositories in Clean Architecture and TypeScript — https://blog.sentry.io/atomic-repositories-in-clean-architecture-and-typescript
- Transactions with DDD and Repository Pattern in TypeScript, part 2 — https://medium.com/@joaojbs199/transactions-with-ddd-and-repository-pattern-in-typescript-a-guide-to-good-implementation-part-2-da0af3e10901
- Repository pattern in NestJS with Drizzle ORM — https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae
- Drizzle docs, Transactions † — https://orm.drizzle.team/docs/transactions
- Martin Fowler, Repository † — https://martinfowler.com/eaaCatalog/repository.html

**Zod / валідація на межі**
- Parse, don't validate in TypeScript — https://dev.to/paradane/parse-dont-validate-in-typescript-a-practical-tutorial-1ahc
- Validation at the Boundary — https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation
- You may need an anti-corruption layer — https://dev.to/jesterxl/you-may-need-an-anti-corruption-layer-52pm
- Alexis King, Parse, don't validate † — https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/

**DI / composition root**
- Mark Seemann, Service Locator is an Anti-Pattern — https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern
- Mark Seemann, Composition Root location — https://blog.ploeh.dk/2019/06/17/composition-root-location/
- Mark Seemann, Service Locator violates encapsulation — https://blog.ploeh.dk/2015/10/26/service-locator-violates-encapsulation/
- Контраргумент: Jimmy Bogard, Service Locator is not an Anti-Pattern — https://www.jimmybogard.com/service-locator-is-not-an-anti-pattern

**Перевірка меж інструментом**
- dependency-cruiser, rules reference — https://raw.githubusercontent.com/sverweij/dependency-cruiser/HEAD/doc/rules-reference.md
- Atomic Object, Dependency Cruiser: restrict imports — https://spin.atomicobject.com/dependency-cruiser-imports/
- Avoid cross-module dependencies with dependency-cruiser — https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b
- Xebia, Taking frontend architecture serious with dependency-cruiser — https://xebia.com/blog/taking-frontend-architecture-serious-with-dependency-cruiser/
- Validate dependencies according to Clean Architecture — https://medium.com/better-programming/validate-dependencies-according-to-clean-architecture-743077ea084c

## 9. Відкриті рішення

- Строгість: «храповик» (нові порушення заборонені, старі в baseline) чи одразу вимагати рефакторинг модуля, якого торкається зміна.
- Розкладка модуля: пласкі файли + `domain.ts`/`ports.ts` (пропозиція) чи підпапки `domain/ application/ infrastructure/ presentation/`.
- Чи підключати hook і CI-крок разом зі скілом, чи окремим кроком.
