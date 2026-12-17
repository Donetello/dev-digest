# mcp — stdio MCP-сервер для coding-агентів (`@devdigest/mcp`)

Тонкий клієнт REST API (`http://127.0.0.1:3001`): дає Claude Code / Cursor / Codex п'ять інструментів DevDigest. Корінь проєкту: [../CLAUDE.md](../CLAUDE.md).

## Стек
TypeScript (ESM, NodeNext) · `@modelcontextprotocol/sdk` 1.32.2 (точна версія) · Zod 4 · vitest. **npm** (не pnpm).

## Команди
- `npm run build` — `tsc` → `dist/` (запуск: `node dist/index.js`).
- `npm run typecheck` — `src/` і `test/` (`tsconfig.test.json`).
- `npm test` — `pretest` збирає `dist/`, далі vitest (hermetic: фейковий `fetch`, in-memory транспорт, один справжній stdio-процес).
- `npm run inspect` / `npm run inspect:cli -- --method tools/list` — MCP Inspector (потрібна мережа для `npx`).

## Карта (`src/`)
- `config.ts`, `log.ts` — env і stderr-логер · `api/` — fetch-клієнт, вузькі Zod-схеми відповідей, помилки
- `refs.ts` — `owner/name` + номер PR → id · `format.ts`, `run-view.ts` — стислий вигляд і ліміти тексту · `run-wait.ts` — очікування з backoff
- `tools/` — обробники без SDK (`definitions.ts` — описи й пласкі схеми входу) · `server.ts`, `index.ts` — єдині файли з SDK

## Конвенції (не дефолтні)
- **stdout — лише протокол.** Жодних `console.log` / `process.stdout`; лог тільки через `log.ts` (stderr).
- SDK імпортується лише в `server.ts` і `index.ts`; жодних імпортів з `server/`, `reviewer-core/`, `client/`, `@devdigest/shared`.
- Чотири принципи інструментів: результат, а не операція; пласкі аргументи; стисла відповідь з жорстким лімітом тексту; помилка веде далі (наступний крок).
- Нова функція API = метод `ApiClient` + схема з коментарем-першоджерелом + тест.
- Єдиний write-інструмент — `run_agent_on_pr`; решта лише `GET`.

## Gotchas
- Без `tsx` у рантаймі: stdin-читач під `tsx watch` на Windows зависає — лише `node dist/index.js`.
- `pretest` збирає `dist/` — stdio-тест запускає саме його.
- `GET /repos/:id/pulls` і `GET /pulls/:id` пишуть у БД — лише з `run_agent_on_pr`.
- `get_blast_radius` резолвить PR через read-only `GET /repos/:id/pulls/:number` (`RefResolver.lookupPull`), не через список; PR, якого DevDigest ще не зберіг, дає крок «відкрий у UI / run_agent_on_pr». Потребує `GET /pulls/:id/blast` на сервері.
- `GET /runs/:id/result` потребує сервера з відповідним endpoint'ом (модуль `reviews`).

## Do-not-touch
- `dist/` — артефакт збірки (у `.gitignore`).

## Далі читати
- **Перед роботою** прочитай [INSIGHTS.md](INSIGHTS.md) цього модуля. [README.md](README.md) · [specs/](specs/README.md) · `../specs/mcp-server/plan.md`
