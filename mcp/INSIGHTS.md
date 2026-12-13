# INSIGHTS — mcp

Живий журнал знахідок цього модуля: що неочевидно, що не спрацювало, що повторюється. Дописується skill'ом
`engineering-insights` (`.claude/skills/engineering-insights/`). Правила: тільки в потрібну секцію, один запис = одна
знахідка, дублі розширюємо, а не додаємо; застаріле видаляє людина під час консолідації. Остання ревізія: 2026-12-11.
Наскрізні знахідки проєкту (кілька модулів, Docker, CI, `vendor/shared`) — у [../INSIGHTS.md](../INSIGHTS.md).

Формат запису: `- **<назва>** · YYYY-MM-DD · confirmed|suspected` і 1-3 рядки «симптом → причина → що робити» + доказ.

## What Works
_Підходи й рішення, що спрацювали й неочевидні._

## What Doesn't Work
_Глухі кути й антипатерни: що пробували, чому не вийшло. Найцінніша секція._

- **Через MCP не знайти наявний прогін за PR** · 2026-12-11 · confirmed
  Запит «останній завершений прогін агента X для PR N» не виконати: `get_findings` вимагає `run_id`, а його дає лише
  `run_agent_on_pr` (новий прогін, витрачає кредити); інструмента «список прогонів PR» немає. Що робити: або додати
  read-only інструмент над `GET /pulls/:id/reviews` (врахувати, що `GET /pulls/:id` пише в БД), або брати `run_id` з UI.
  Доказ: `src/tools/definitions.ts` (5 інструментів), сесія 2026-12-11.

## Codebase Patterns
_Конвенції й архітектурні рішення, яких немає в коді чи документації._

- **`hygiene.test.ts` ловить `@devdigest/` навіть у коментарях** · 2026-12-11 · confirmed
  Тест шукає рядок регексом по тексту `src/**`, а не по імпортах, тож коментар-першоджерело на кшталт «дзеркало
  `@devdigest/shared`» валить його. Посилайся на серверний файл шляхом (`server/src/modules/…/schemas.ts`), без назви
  пакета. Доказ: `test/hygiene.test.ts`, коментар у `src/api/schemas.ts`.
  Update 2026-12-11: той самий регекс (рядок ~32) ловить у будь-якому тексті `src/**` ще й `../server`, `../reviewer-core`,
  `../client`, `drizzle`, `fastify`, `postgres` — тож слово «fastify» чи «postgres» у коментарі теж валить тест.

## Tool & Library Notes
_Квірки залежностей, інструментів, версій, ОС._

- **API SDK 1.32.2 працює так, як описано в плані (ризик знято)** · 2026-12-11 · confirmed
  Перевірено локально: `registerTool`, `extra.signal`, `extra.sendNotification`, `extra._meta.progressToken`,
  `InMemoryTransport.createLinkedPair`, `Client.callTool(…, { onprogress, signal })`. Клієнтський `AbortSignal` скасовує
  `extra.signal` на сервері, і `cancelRun` викликається рівно раз. zod 4.6.7 — одна копія, SDK її перевикористовує.
  Доказ: `test/server.test.ts`, `test/tools.test.ts`; `npm ls zod` (deduped).
- **vitest fake timers не спрацьовують на `AbortSignal.timeout` у `fetch`** · 2026-12-11 · confirmed
  `ApiClient` ставить `AbortSignal.timeout(...)` на кожен запит. Під fake timers запит, що «висить», за таймаутом не
  обірветься: `run-wait`-тести працюють лише тому, що фейковий `fetch` відповідає одразу. Таймаут клієнта тестуй на
  реальних таймерах із малим значенням (`timeoutMs: 20`). Доказ: `test/api-client.test.ts`, `test/run-wait.test.ts`.
- **Реєстрація `devdigest` із сесії застосунку: `claude` нема в PATH Bash-інструмента** · 2026-12-11 · confirmed
  `claude mcp list` у Bash → `command not found`; PowerShell знаходить `C:\Users\orest\.local\bin\claude.exe`. Через нього
  `claude mcp add devdigest -s local …` спрацював, `claude mcp get devdigest` → `✓ Connected` навіть без запущеного API
  (рукостискання stdio не ходить у REST). Інструменти в поточній сесії не з'являються — лише після перезапуску.
  Доказ: сесія 2026-12-11.
  Update 2026-12-11 (Blast Radius): так само зі зміною коду інструмента — процес MCP сесії тримає стару збірку (опис
  `get_blast_radius` лишився «NOT IMPLEMENTED»). Перевірити нову збірку без перезапуску: `npm run build` і короткий скрипт
  із `Client` + `StdioClientTransport` (`command: 'node', args: ['dist/index.js']`), запущений з теки `mcp/` (там SDK у
  `node_modules`) → `listTools` + `callTool`.
