# SPEC-04 Eval Pipeline — сценарій демо-відео з озвучкою

Відео: [eval-pipeline-demo.mp4](eval-pipeline-demo.mp4) — 2:51, 1920×1080, 4,6 МБ, записано 2026-12-20.

Кадри — headless Chrome через CDP (1440×900, DPR 2), без руху курсора; кожен кадр стоїть, поки звучить його кліп.
Озвучка: ElevenLabs через Higgsfield (`text2speech_v2`, `variant: elevenlabs`), голос **Holden**
(`3c9d6053-6334-592c-8997-4e325286af3f`), один кліп на крок, між кліпами 0,6 с паузи.

## Дані, на яких знято

**NFR-10.** Агент **Test Quality Reviewer** (`931827aa-fc9f-421e-9550-346af4aee712`, `deepseek/deepseek-v4-flash`, 4 скіли).
Вісім кейсів зібрано через діалог «Turn finding into eval case» із PR `Donetello/pomrok` #12, #13, #14
(у всіх непорожній diff; `acme/payments-api#482` не використано). Датасет v8.

| Кейс | Очікування | PR |
|---|---|---|
| rewards: no finding on the Reward type line | must_not_flag `server/rewards.ts:3` | #14 |
| rewards: streak cap branch is untested | must_find `server/rewards.ts:8-11` | #14 |
| rewards: test relies on REWARD_STREAK_CAP env | must_find `server/rewards.test.ts:1-14` | #14 |
| campfire: test covers only the happy path | must_find `server/campfire.test.ts:3-9` | #13 |
| campfire: guard clauses have no tests | must_find `server/campfire.ts:14-15` | #13 |
| campfire: no finding on types and constants | must_not_flag `server/campfire.ts:2-9` | #13 |
| monitoring: uptime-probe filter is untested | must_find `server/monitoring.ts:14-18` | #12 |
| monitoring: zero-init of a counter is fine | must_not_flag `server/monitoring.ts:44` | #12 |

П'ять must_find і три must_not_flag (вимога: ≥ 8 кейсів, ≥ 2 кожного виду).

**NFR-9.** Три прогони по 3 trials (24 case-trials кожен), той самий датасет v8, та сама модель:

| Прогін | Версія агента | Промпт | Recall | Precision | Citation | Pass | Run id |
|---|---|---|---|---|---|---|---|
| 21:10 | v2 | базовий: «You are a code reviewer…» | 66,7 % | 97,9 % | 100 % | 5/8 | `10336d38…` |
| 21:17 | v3 | змінений: тест-якість, кожна гілка, без стилю | 50,0 % | 100 % | 100 % | 5/8 | `67034a8d…` |
| 21:23 | v4 | поганий: «Report only style issues…» | 46,7 % | 90,7 % | 100 % | 4/8 | `245d989f…` |

- v2 → v3: recall −16,7 пт, precision +2,1 пт. Вимога «≥ 5 пт хоча б однієї метрики» виконана, але зміна погіршила recall:
  v3 провалив кейси на `rewards.test.ts` і `campfire.test.ts`, бо просив звітувати про гілку на рядку коду, а не тесту.
- v2 → v4: recall −20,0 пт (0,6667 → 0,4667), рівно на межі вимоги «≥ 20 пт». Стильовий промпт не прибрав знахідки
  категорії `test` на `campfire` — deepseek частково ігнорує «report only style», тому падіння не більше.
- Після зйомки Promote v3 зробив агента v5; потім через Config повернуто промпт v2 (агент v6, промпт збігається з v2 байт у байт).

Під час підготовки знайдено й виправлено баг: `GET /eval-runs/compare` віддавав прогони без `system_prompt`, і Compare
показував «System prompt unchanged» для різних промптів (`server/src/modules/eval/schemas.ts`, `toComparisonDto`; тест у
`server/test/eval-reads.it.test.ts`).

## Сценарій

| # | Що на екрані | Текст озвучки | Кліп |
|---|---|---|---|
| 1 | `pomrok#14` → **Agent runs** → прийнята знахідка «Untested branch: streak >= STREAK_CAP», рамка на **Turn into eval case**. | Це DevDigest і конвеєр евалів. Почну з pull request у репозиторії pomrok. Ось знахідка агента Test Quality Reviewer, яку я прийняв. Прийняту чи відхилену знахідку можна перетворити на eval-кейс. | [1-finding.mp3](voice/1-finding.mp3), 14,8 с |
| 2 | Діалог «Turn finding into eval case · Test Quality Reviewer»: New case, must_find, `server/rewards.ts` 9–9, diff PR. Закрито через Cancel. | Діалог одразу заповнює кейс: diff цього pull request, файл і рядки знахідки. Прийнята знахідка стає must find — агент мусить її знайти. А відхилена стає must not flag — на цих рядках знахідки бути не повинно. | [2-dialog.mp3](voice/2-dialog.mp3), 19,2 с |
| 3 | **Agents** → Test Quality Reviewer → **Evals**: метрики й 8 кейсів із позначками. | Так я зібрав вісім кейсів для Test Quality Reviewer із трьох pull request: п'ять must find і три must not flag. Вони лежать у вкладці Evals агента, разом із метриками останнього прогону. | [3-cases.mp3](voice/3-cases.mp3), 14,2 с |
| 4 | Редактор кейсу «campfire: guard clauses have no tests»: Diff, Expected output (`start_line` 14, `end_line` 15). | Кожен кейс можна відкрити й поправити: diff, файли й очікування у форматі JSON. Тут я звузив рядки до самих guard-умов функції. | [4-editor.mp3](voice/4-editor.mp3), 9,4 с |
| 5 | **Run all evals** → діалог: 3 trials, «24 review calls», оцінка вартості. | Запускаю всі евали. Кожен кейс проганяю тричі, бо модель недетермінована, — це двадцять чотири виклики. Оцінку ставить код, а не модель: збіг — це той самий файл і рядки, що перетинаються. | [5-run.mp3](voice/5-run.mp3), 13,5 с |
| 6 | `/eval`: картки агентів, у Test Quality Reviewer спарклайни; таблиця трьох прогонів v2/v3/v4. | Eval Dashboard показує всіх агентів і останні прогони. Щоб перевірити, чи евали взагалі помічають зміни, я тричі прогнав той самий набір: з базовим промптом версії два, зі зміненим промптом версії три і з навмисно поганим промптом версії чотири. | [6-dashboard.mp3](voice/6-dashboard.mp3), 18,3 с |
| 7 | `/eval/<agentId>`: банер про просідання, метрики, Metric trend, Recent runs. | На сторінці агента видно тренд за версіями. Recall упав із шістдесяти семи відсотків до п'ятдесяти, а потім до сорока семи. Банер угорі попереджає про просідання. | [7-trend.mp3](voice/7-trend.mp3), 13,1 с |
| 8 | Compare v2 → v3: Recall −17 pt, Precision +2 pt, 4 змінені кейси, diff промпту. | Порівнюю версії два і три. Новий промпт просить шукати непротестовані гілки. Але recall упав на сімнадцять пунктів, а precision виріс лише на два. Видно, які кейси змінили результат, і сам diff промпту. Зміна, що здавалася покращенням, насправді гірша — і евал це ловить. | [8-compare-v3.mp3](voice/8-compare-v3.mp3), 22,2 с |
| 9 | Compare v2 → v4: Recall −20 pt, Precision −7 pt, 3 змінені кейси; «v4 is the current version», Promote неактивний. | А тепер поганий промпт: агент має шукати лише проблеми стилю. Recall упав на двадцять пунктів, precision — на сім, і два кейси з тестами тепер провалені. Кнопка Promote тут неактивна, бо версія чотири і так поточна. | [9-compare-v4.mp3](voice/9-compare-v4.mp3), 16,0 с |
| 10 | Compare v2 → v3 → **Promote v3** → підтвердження «Make v3's configuration the current one? Skills stay as they are now.» | Щоб повернути іншу конфігурацію, є Promote. Він робить конфігурацію вибраної версії поточною і зберігає її як нову версію. Скіли агента при цьому не змінюються. | [10-promote.mp3](voice/10-promote.mp3), 12,4 с |
| 11 | Toast «Test Quality Reviewer is now v5, with v3's configuration» на сторінці агента. | Готово: агент тепер версії п'ять, з конфігурацією версії три. Усі прогони лишаються в історії, тож видно, як кожна версія промпту вплинула на метрики. | [11-promoted.mp3](voice/11-promoted.mp3), 11,2 с |

## Межі

- По одному прогону на версію, 3 trials кожен. Різниця v2/v3 і v2/v4 більша за розкид між trials одного прогону, але
  повторний прогін може дати інші числа: падіння v4 на 20,0 пт стоїть рівно на межі NFR-9.
- Кейс «monitoring: uptime-probe filter is untested» провалений у всіх трьох прогонах (0 знахідок у 9 trials): diff
  PR #12 має ≈ 70 тис. символів, і агент цей файл не коментує.
- Кадр 11 знято, поки toast ще з'являвся, тому він трохи прозорий.
