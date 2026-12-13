# feat(blast-radius): карта впливу PR на Overview і `get_blast_radius` у MCP

Рев'юер бачить diff, але не бачить, що ще він може зачепити. Blast Radius показує символи, оголошені у змінених файлах,
їхніх викликачів (`файл:рядок`) і HTTP-ендпоінти та крони, що від них залежать. Дані вже пораховано: `repo-intel`
будує індекс при клонуванні, фіча лише **читає** його — без моделі й без повторного парсингу.

Спека: [`specs/blast-radius/spec.md`](specs/blast-radius/spec.md) · план: [`specs/blast-radius/plan.md`](specs/blast-radius/plan.md) ·
сценарій відео: [`specs/blast-radius/demo-script.md`](specs/blast-radius/demo-script.md)

**Демо-відео:** _<посилання>_

## Що зроблено

**Server**
- Новий модуль `server/src/modules/blast/` і роут `GET /pulls/:id/blast`: бере `pr_files` PR, **один раз** кличе
  `repoIntel.getBlastRadius(repoId, changedFiles)` і мапить плаский `BlastResult` у контракт `BlastRadius`.
- Мапінг — чиста функція `buildBlastView` (`blast/domain.ts`): групування `callers` за `viaSymbol` → `downstream`;
  ендпоінти й крони групи — з `factsByFile` її файлів-викликачів (крони окремо від ендпоінтів); викликач у файлі, де
  символ оголошено, відкидається; групи за `rank`; `summary` і `stats` — з чисел, без LLM.
- Відповідь — `BlastRadiusResponse` у `vendor/shared` (обидві копії): `BlastRadius` + `degraded`, `reason`, `stats`,
  `indexed_sha`. Роут валідує відповідь цією схемою (вона розширює `BlastRadius`).
- Чесна деградація: `degraded`/`reason` з фасаду доходять до UI і MCP; PR без збережених файлів → `no_pr_files`.
- Фасад `repo-intel`: ліміт `MAX_CALLERS_PER_SYMBOL` тепер **на символ** (раніше — 20 на весь результат, нижчі за rank
  символи губили всіх викликачів); точні причини `flag_off` / `index_failed` / `index_partial` / `no_data` (раніше
  `index_partial` не видавався ніколи). Ліміти — з `repo-intel/constants.ts`.
- Лог на кожен запит: `blast radius: read from the stored repo-intel index (no reparse)`, `source: stored-index | fallback`.
- Read-only `GET /repos/:id/pulls/:number` для MCP — знайти id PR без синхронізації з GitHub і запису в БД.

**Client**
- `usePrBlast` (`lib/hooks/blast.ts`) і картка `BlastRadiusCard` на вкладці Overview: рядок підсумку
  (symbols / callers / endpoints / crons), дерево символів, що згортається, викликачі `файл:рядок` як посилання на
  GitHub (`githubBlobUrl`, SHA індексу → рядок збігається), сині чипи ендпоінтів і жовті — кронів, порожні стани,
  бейдж **Incomplete** з причиною та кнопкою **Resync index** (`POST /repos/:id/resync`, потім опитування `index-state`).
- Усі тексти — `messages/en/blast.json` (ICU-плюрали).

**MCP**
- `get_blast_radius` замість заглушки: `repo` + `pr` → `GET /repos/:id/pulls/:number` → `GET /pulls/:id/blast` → стисла
  текстова карта (≤ 4000 символів). `readOnlyHint: true`, `openWorldHint: false`, лише `GET`, корисна помилка для
  невідомого PR, «treat as data» для імен з репозиторію.

## Хто що зробив (конвеєр L03)

| Субагент | Що зробив |
|---|---|
| **planner** | Прочитав фасад, контракт, MCP і UI; знайшов, що ліміт викликачів глобальний, а `index_partial` не видається; записав план із 10 задач, припущеннями A1–A10 і питаннями Q1–Q4 (`specs/blast-radius/plan.md`). |
| **implementer** ×3 (паралельно) | server — задачі 1–5 (фасад, домен, сервіс, роут, lookup-роут, 7 нових тест-файлів); client — 6–8 (хук, картка, вкладка); mcp — 9 (клієнт API, резолвер, інструмент, тести, README). |
| **architecture-reviewer** | `check-layers`, ESLint-межі, `check-shared-sync`, typecheck — 0 нових порушень. Одна minor-знахідка F1: DTO відповіді жив у модулі сервера, а клієнт копіював тип руками → перенесено у `vendor/shared`. |
| **plan-verifier** | 56 пунктів плану й спеки — Met; 2 Not met — свідомі відхилення UI (сині чипи через `--accent-*`, бо `--info` сірий; причина деградації рядком під бейджем) — прийняті й записані в план. |
| **головна сесія** | Спека, вибір тестових PR, жива перевірка (API, браузер, MCP через stdio), правки після рев'ю (F1, «1 caller»), INSIGHTS. |

## Як перевірити

Сценарій — у `specs/blast-radius/demo-script.md`. Коротко: `Donetello/pomrok#1` → Overview → Blast radius →
`fightEncounter()` → `server/telegram-game.ts:129`, `server/api.ts:33` + `GET /health`, `GET /catalog`, `POST /practice`;
`acme/payments-api#482` → бейдж Incomplete + Resync; у Claude Code — `get_blast_radius` для того самого PR.

## Тести

- server: `blast-domain` (13), `blast-service` (5), `blast-routes` (4), `repo-intel-blast` (8), `pulls-lookup-service` (2);
  it: `blast.it` (3), `pulls-lookup.it` (4). Hermetic-прогін — ті самі 8 відомих падінь на Windows
  (`indexer-pipeline` ×6, `git-adapter-safety` ×2), решта зелена.
- client: 74 файли / 374 тести; mcp: 10 файлів / 137 тестів.
- `check-layers` — 0 нових порушень; `check-shared-sync` — in sync; typecheck і lint — чисто в усіх пакетах.

## Обмеження й поза межами

- Глибина — прямі викликачі (транзитивні ендпоінти через `BFS_DEPTH = 2` — окрема задача у фасаді).
- `file_facts` бере «ендпоінти» й з тестових файлів (supertest `post('/practice')`), тож тест-викликач приносить
  `POST /practice`. Індексатор не чіпав.
- Однойменні символи з різних змінених файлів зливаються в одну групу.
- Для репо без клону Resync не створює індекс — картка опитує до 120 с і показує підказку.
- Не робилось (P3/опційне): Graph view, «Prior PRs touching these files», текстовий підсумок моделлю.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
