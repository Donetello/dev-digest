# Blast Radius — сценарій демо-відео (1–3 хв)

Підготовка: `./scripts/dev.sh` (або API :3001 + web :3000), індекс `Donetello/pomrok` у стані `full`:

```bash
curl http://localhost:3001/repos/ce91aa6f-6e71-45a5-8e85-3cf3c87c4dbb/index-state   # status: "full"
```

Тестовий PR: **`Donetello/pomrok#1`** — `http://localhost:3000/repos/ce91aa6f-6e71-45a5-8e85-3cf3c87c4dbb/pulls/1?tab=overview`.
Стан «неповний індекс»: **`acme/payments-api#482`** — `http://localhost:3000/repos/32f9986a-7592-4d2a-9845-6a1ca80fdd4e/pulls/482?tab=overview`.

| # | Що показати | Що сказати |
|---|---|---|
| 1 | PR #1 → вкладка **Overview** → картка **Blast radius**. Рядок підсумку: `50 symbols · 34 callers · 4 endpoints · 0 crons`. | «Зверху підсумок: скільки символів змінено, скільки в них викликачів, скільки ендпоінтів і кронів зачеплено.» |
| 2 | Розгорнути `fightEncounter()` (2 callers): `server/telegram-game.ts:129`, `server/api.ts:33`; під ними чипи `GET /health`, `GET /catalog`, `POST /practice`. Згорнути/розгорнути інший символ. | «Під кожним символом — хто його викликає, `файл:рядок`, і які HTTP-маршрути від нього залежать. Символи — за rank, найважливіше зверху.» |
| 3 | Відкрити в редакторі `server/api.ts` рядок 33 (виклик `fightEncounter(...)` у хендлері `/practice`) і `server/telegram-game.ts:129`. | «Це справді місця, які *використовують* змінену функцію, а не її власні залежності; файл, де вона оголошена, у список не потрапляє.» |
| 4 | Клік на `server/api.ts:33` → нова вкладка GitHub, `blob/<sha індексу>/server/api.ts#L33`, рядок підсвічено. | «Посилання веде на SHA, на якому збудовано індекс, тож номер рядка збігається.» |
| 5a | Стан «немає викликачів»: символ без викликачів у список не потрапляє; якщо у PR узагалі немає викликачів — текст `N changed symbols, no downstream callers found.` (PR без символів, напр. `pomrok#13`, показує «No symbols are declared in the changed files…»). | «Порожнього екрана немає — завжди зрозумілий текст.» |
| 5b | `acme/payments-api#482` → бейдж **Incomplete**, рядок «This repository has no usable index yet…» і кнопка **Resync index**. | «Коли індекс неповний або його немає — окрема позначка з причиною й кнопка перебудувати індекс.» |
| 6 | Claude Code (після перезапуску сесії, щоб підхопити нову збірку MCP): «Покажи карту впливу PR #1 у Donetello/pomrok» → інструмент `get_blast_radius` → `Blast radius of Donetello/pomrok#1: 50 changed symbols, 34 callers, 4 endpoints…`, `fightEncounter - 2 callers`, `<- server/api.ts:33 (…)`, `endpoints: GET /health, GET /catalog, POST /practice`. | «Те саме, що в браузері: інструмент просто читає роут `GET /pulls/:id/blast`.» |
| 7 | Лог API: `blast radius: read from the stored repo-intel index (no reparse)`, `source: "stored-index"`, `durationMs: ~40`. | «Карта не викликає модель і не парсить репозиторій: AST і граф імпортів уже збудував `repo-intel` при клонуванні, роут лише читає готовий індекс з Postgres.» |

Альтернатива для кроку 6 без перезапуску сесії — `cd mcp && npm run inspect:cli -- --method tools/call --tool-name get_blast_radius --tool-arg repo=Donetello/pomrok --tool-arg pr=1`.
