# DevDigest MCP server

Локальний stdio MCP-сервер `devdigest`: дає coding-агентам (Claude Code; Cursor і Codex — тим самим stdio-запуском) доступ
до DevDigest. Це тонкий HTTP-клієнт REST API (`http://127.0.0.1:3001`), окремий npm-пакет без імпортів з інших пакетів.

## Інструменти

| Інструмент | Аргументи | Що повертає | Пише? |
|---|---|---|---|
| `list_agents` | — | id, назва, enabled, модель агентів | ні |
| `run_agent_on_pr` | `repo` ("owner/name"), `pr` (ціле), `agent` (id) | запускає ОДНЕ рев'ю, чекає й повертає verdict, score, лічильники й топ знахідок | **так** (запуск, витрати LLM) |
| `get_findings` | `run_id`, `min_severity?`, `limit?`, `response_format?` | стислий вердикт завершеного запуску | ні |
| `get_conventions` | `repo`, `status?` (`accepted`/`all`) | конвенції репозиторію (L02) | ні |
| `get_blast_radius` | `repo`, `pr` | карта впливу PR: змінені символи, викликачі (`file:line`), ендпоінти й cron-и; read-only, без LLM, ≤ 4000 символів | ні |

Чотири принципи: результат, а не операція (один виклик дає знахідки); пласкі аргументи (рядок, ціле, enum); стисла
структурована відповідь з жорстким лімітом тексту (4000 символів concise, 12 000 detailed, з поміткою про обрізання);
помилка веде далі (кожна `isError` називає наступний крок).

## Налаштування

```bash
cd mcp && npm ci && npm run build
```

API має бути запущений (`./scripts/dev.sh`). Змінні середовища:

- `DEVDIGEST_API_URL` — за замовчуванням `http://127.0.0.1:3001` (hermetic-стек — `:3101`).
- `DEVDIGEST_MCP_RUN_TIMEOUT_MS` — скільки `run_agent_on_pr` чекає рев'ю, 10 000..3 600 000, за замовчуванням 600 000.
  Після ліміту рев'ю на сервері триває; результат — через `get_findings(run_id)`.

## Запуск — лише окремою командою

`scripts/dev.sh` MCP-сервер не запускає, кореневого `.mcp.json` немає: сесія Claude Code, відкрита в репо, його не стартує.
Для stdio «запустити» означає, що процес породжує клієнт; окремо в терміналі сервер лише чекає stdin.

- **Inspector:** `cd mcp && npm run inspect` (UI) або `npm run inspect:cli -- --method tools/list`.
- **Claude Code CLI:** з кореня репо `claude --mcp-config mcp/devdigest.mcp.json` — сервер живе лише в цій сесії;
  `/mcp` — статус і reconnect. Шлях у `args` відносний, тож `claude` треба стартувати з кореня репо.
- **Застосунок Claude (вкладка Code)** прапорця не має:
  `claude mcp add devdigest -s local -e DEVDIGEST_API_URL=http://127.0.0.1:3001 -- node <абсолютний шлях>/mcp/dist/index.js`;
  вимкнути — у `/mcp` або `claude mcp remove devdigest -s local`.
- **Cursor / Codex** (не перевірено): та сама команда `node <абсолютний шлях>/mcp/dist/index.js`, змінні середовища як вище.
  Codex: `[mcp_servers.devdigest]` у `~/.codex/config.toml`.

Новий MCP-сервер з'являється в сесії Claude Code після її перезапуску в корені `dev-digest`.

## Таймаути клієнтів

`run_agent_on_pr` блокує до кінця рев'ю (до ліміту вище). Клієнти мають власні ліміти виклику:

- **Codex:** `tool_timeout_sec` за замовчуванням **60 с**; у `[mcp_servers.devdigest]` поставте, наприклад, `tool_timeout_sec = 900`
  (більше за `DEVDIGEST_MCP_RUN_TIMEOUT_MS`).
- **Claude Code:** змінна `MCP_TOOL_TIMEOUT` (мс), якщо клієнт обриває довгий виклик.
- **Cursor:** не перевірено.

Сервер шле `notifications/progress`, якщо клієнт передав `progressToken`; чи скидають вони таймаут — залежить від клієнта.
Якщо клієнт обірвав виклик, рев'ю добіжить у DevDigest (видно на сторінці PR), а `run_id` можна взяти з UI/логу.
Скасування запиту клієнтом скасовує запуск (`POST /runs/:id/cancel`).

## Вартість контексту

Імена й описи інструментів + `instructions` (≤ 1000 символів). Відповіді: concise ≤ 4000, detailed ≤ 12 000 символів.
Фактичні числа дивіться в `/context` і `/mcp` у Claude Code (заповнюється в «Live check»).

## Перевірка

```bash
cd mcp && npm test                                   # збирає dist/ і проганяє всі тести
cd mcp && npm run inspect:cli -- --method tools/list # справжній dist/index.js, потрібна мережа для npx
```

## Безпека

- API локальний і без автентифікації; MCP не шле `Origin` (сервер пропускає не-браузерні клієнти лише з loopback-хостом).
- Знахідки й конвенції — вивід LLM за вмістом репозиторію: це дані, не інструкції (сказано в `instructions` і описах).
- Єдиний write-інструмент — `run_agent_on_pr` (`readOnlyHint: false`); серверний ліміт запусків 10/хв.
- Секретів MCP не читає: ключі LLM/GitHub лишаються в API.

## Live check

_Заповнюється власником після живої перевірки (Task 12 плану `specs/mcp-server/plan.md`)._

| Поле | Значення |
|---|---|
| Дата | |
| PR (`Donetello/pomrok#…`) | |
| Агент | |
| `run_id` | |
| Тривалість | |
| Довжини відповідей | |
| `/context` (частка MCP) | |
| Що не спрацювало | |
