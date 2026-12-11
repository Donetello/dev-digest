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

## Відео з озвучкою

Зібране відео: [blast-radius-demo.mp4](blast-radius-demo.mp4) (2:46, 1920×1200, PR `Donetello/pomrok#1`). Озвучка:
ElevenLabs через Higgsfield (`text2speech_v2`, `variant: elevenlabs`), голос **Holden**
(`3c9d6053-6334-592c-8997-4e325286af3f`), один кліп на крок, між кліпами 0,5 с паузи.

Кліпи (2026-12-11): 1 — 23,3 с · 2 — 27,8 с · 3 — 31,4 с · 4 — 15,0 с · 5 — 24,9 с · 6 — 23,8 с · 7 — 16,2 с.
Job id у бібліотеці Higgsfield: `9b6a7955…`, `d8063dbb…`, `c081e199…`, `6a40196b…`, `2968628a…`, `e11adee4…`, `e9b2e51b…`.

| # | Кадри | Текст озвучки |
|---|---|---|
| 1 | PR #1 → Overview; прокрутка до Blast radius; рамка на рядку `50 symbols · 34 callers · 4 endpoints · 0 crons` (наближено). | Це DevDigest. Відкриваю тестовий pull request — перший PR репозиторію pomrok — і на вкладці Overview знаходжу блок Blast radius. Зверху — підсумок: п'ятдесят змінених символів, тридцять чотири викликачі, чотири HTTP-ендпоінти й нуль кронів. Одним рядком видно, наскільки далеко може дістати ця зміна. |
| 2 | `fight()` згорнуто, `fightEncounter()` розгорнуто; рамка на викликачах, потім на чипах ендпоінтів (наближено). | Під підсумком — змінені символи, кожен зі своїм лічильником викликачів. Розгортаю fightEncounter: два викликачі у форматі файл і рядок — telegram-game.ts, рядок 129, і api.ts, рядок 33. Під ними — ендпоінти, що від нього залежать: GET health, GET catalog і POST practice. |
| 3 | Код на SHA індексу `807353b`: `server/api.ts:33` (обробник `/practice`), `server/telegram-game.ts:129`, `server/combat.ts:88–89` (оголошення й виклик `fight()`). | Перевіримо в коді. У api.ts на 33-му рядку обробник POST practice викликає fightEncounter. У telegram-game, на рядку 129, бот так само запускає нею бій. А сама fightEncounter оголошена в combat.ts і всередині викликає fight — це її власна залежність, і серед викликачів її немає. Карта показує тих, хто використовує змінену функцію, а не те, від чого вона залежить. |
| 4 | Курсор на `server/api.ts:33` → GitHub `blob/807353b…/server/api.ts#L33`, рядок підсвічено. | Кожен файл і рядок — це посилання. Клікаю на api.ts, рядок 33, — і GitHub відкриває саме цей рядок. Посилання веде на коміт, на якому збудовано індекс, тож номер рядка не з'їжджає. |
| 5 | `pomrok#14`: «No symbols are declared in the changed files…»; `acme/payments-api#482`: бейдж **Incomplete**, причина й **Resync index**. | Тепер крайні стани. Символ без викликачів у список не потрапляє, а коли показати нічого, блок каже це текстом: у чотирнадцятому PR у змінених файлах не оголошено жодного символу. А в репозиторії acme payments-api індексу ще немає: блок позначено як Incomplete, поруч — причина й кнопка Resync index, щоб перебудувати індекс. |
| 6 | Claude Code: запит → `devdigest - get_blast_radius (MCP)` → вивід; поруч — та сама картка на сторінці. | Те саме доступно coding-агентові. У Claude Code прошу карту впливу для першого PR pomrok — він викликає MCP-інструмент get_blast_radius. Відповідь збігається зі сторінкою: п'ятдесят символів, тридцять чотири викликачі, чотири ендпоінти, а для fightEncounter — ті самі два рядки й ті самі три маршрути. |
| 7 | Лог API: `blast radius: read from the stored repo-intel index (no reparse)`, `source: "stored-index"`, `durationMs: 45`. | І головне: карта не викликає модель і не парсить репозиторій заново — синтаксичні дерева й граф викликів repo-intel будує один раз під час індексації, а тут лише читає готовий індекс з Postgres, за десятки мілісекунд. |

### Нотатки до запису

- Кадри сторінки знято headless Chrome через CDP (1440×900, `deviceScaleFactor: 2`). Сторінка PR гортається у
  внутрішньому контейнері, а не у `window`, і зверху ~230 px липкої шапки: щоб картку не накрило, прокручувати
  найближчого прокручуваного предка на `top − 260`. Рамки й курсор — накладки поверх сторінки, вміст не змінено.
- Стану `N changed symbols, no downstream callers found.` жоден PR у `pomrok` не дає (у PR із символами завжди є
  викликачі), тому крок 5 показує `pomrok#14` (`No symbols are declared…`). Сам текст покрито тестом `BlastRadiusCard`.
- Крок 6 — реальний виклик `get_blast_radius` з цієї сесії Claude Code, відмальований як термінал (CLI `claude` на
  машині не в `PATH`, тож запису екрана терміналу немає); вивід інструмента — дослівний, обрізаний після 11 рядків.
- Крок 3 — сторінки з файлами на SHA індексу (`git show 807353b:server/…` у клоні), а не редактор.
