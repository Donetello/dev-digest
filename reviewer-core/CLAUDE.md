# reviewer-core — чисте ядро рев'ю (`@devdigest/reviewer-core`)

diff → prompt → LLM → структурований вивід → grounding gate → `Review`. Єдиний споживач у starter'і — `server`. Корінь проєкту: [../CLAUDE.md](../CLAUDE.md).

## Стек
TypeScript (ESM) · Zod · `openai` SDK (через OpenRouter) · vitest. **npm** (не pnpm).

## Команди
- `npm test` — hermetic, зі stub `LLMProvider`, без ключів і мережі.
- `npm run typecheck` — `src/` і `test/` (`tsconfig.test.json`); `npm run build` — лише `src/` (JS пакет не емітить).

## Карта (`src/`)
- `index.ts` — публічний API · `prompt.ts` — `assemblePrompt`, `wrapUntrusted`, `INJECTION_GUARD`
- `grounding.ts` — `groundFindings` (відкидає знахідки без реальних рядків diff)
- `llm/structured.ts` (Zod → JSON Schema, parse-with-repair) · `llm/openrouter.ts`
- `review/run.ts` (оркестрація, single-pass) · `review/reduce.ts` (map-reduce) · `output/to-review.ts` (CI payload)

## Конвенції (не дефолтні)
- **Чистота:** жодних БД, GitHub, FS. Єдиний side effect — виклик LLM через **інжектований** `LLMProvider`.
- Grounding gate обов'язковий; score перераховується з тих знахідок, що вижили, а не береться від моделі. Verdict узгоджується з ними ж (`reconcileVerdict`): `approve` + CRITICAL → `request_changes`, `request_changes` без знахідок → `comment`.
- `kind` у знахідках моделі недовірений: `reviewPullRequest` викликає `groundFindings` з `fullFileKinds: ['lethal_trifecta']` (цей kind просить промпт Security Reviewer); `secret_leak`/`phantom`/`hook` від моделі мусять цитувати рядок diff, повний виняток — лише для власних сканерів.
- Недовірений вміст (diff, PR body) завжди проходить через `wrapUntrusted` — захист від prompt injection.
- Необов'язкові слоти prompt'а (`skills`, `memory`, `callers`) у starter'і не передаються — секції просто відсутні. `specs` — це `ProjectDocument[]` (`{ path, text }`): документи проєкту, кожен у своєму `<untrusted>`-блоці з `### <path>`; без документів секції немає.

## Gotchas
- Споживається як **TypeScript-вихідники** через alias `@devdigest/reviewer-core` → `../reviewer-core/src` у tsconfig сервера.
- Тестувати зі stub-провайдером; реальні виклики LLM у тестах не допускаються.

## Do-not-touch
- Не додавати імпорти БД/GitHub/FS і не обходити grounding gate.
- Пакет — внутрішнє кільце за skill `onion-architecture` (`.claude/skills/onion-architecture/SKILL.md`): лише `zod`, I/O приходить портом. Перевірка: `node .claude/skills/onion-architecture/scripts/check-layers.mjs` (наявні імпорти `openai` у `llm/` заморожено, нових не додавати).

## Далі читати
- **Перед роботою** (одразу після запиту користувача) прочитай [INSIGHTS.md](INSIGHTS.md) цього модуля. **Наприкінці** запиши лише суттєве й нове і прокоментуй (`Update YYYY-MM-DD:`) записи, на які спирався, через skill `engineering-insights` (спершу перечитай файл: дубль не пиши; нема суттєвого — нічого не пиши).
- **Перед зміною пайплайна рев'ю** (промпт, grounding, оркестрація, score) прочитай [README.md](README.md): діаграма пайплайна й порядок кроків.
- [docs/](docs/README.md) · [specs/](specs/README.md) · [INSIGHTS.md](INSIGHTS.md)
