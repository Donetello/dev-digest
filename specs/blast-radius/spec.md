# Blast Radius — специфікація (домашнє завдання L04)

Рев'юер бачить diff, але не бачить, що ще в репозиторії може зачепити зміна. Blast Radius показує:

- які символи оголошені у змінених файлах PR;
- хто імпортує або викликає ці символи (`файл:рядок`);
- які HTTP-ендпоінти й крони можуть залежати від зміненого коду.

Дані вже пораховано: модуль `repo-intel` будує індекс під час клонування. Фіча **нічого не аналізує заново і не
викликає модель** — читає готовий індекс через `repoIntel.getBlastRadius(repoId, changedFiles)` і показує його.

Дві поверхні: блок Blast radius на вкладці Overview сторінки PR і MCP-інструмент `get_blast_radius` у `devdigest-mcp`,
що віддає ту саму карту. Обидві читають один роут `GET /pulls/:id/blast`.

## Вихідні дані (вже є в коді)

- `RepoIntel.getBlastRadius` → `BlastResult` (`server/src/modules/repo-intel/types.ts`): `changedSymbols`,
  плаский `callers[{ file, symbol, viaSymbol, line, rank }]`, `impactedEndpoints` («METHOD /path»), `factsByFile`
  (ендпоінти й крони по файлу-викликачу), `degraded` + `reason` (`flag_off | index_failed | index_partial |
  repo_too_large | no_data`). Фасад не кидає.
- Контракт `BlastRadius` у `vendor/shared/contracts/brief.ts` (копії в `client` і `server` ідентичні):
  `changed_symbols[]`, `downstream[{ symbol, callers[{ name, file, line }], endpoints_affected[], crons_affected[] }]`,
  `summary`. Поля `degraded`/`reason` у контракті немає.
- Ліміти `MAX_CALLERS_PER_SYMBOL = 20`, `BFS_DEPTH = 2` — `server/src/modules/repo-intel/constants.ts`.
- `githubBlobUrl(repoFullName, sha, file, startLine)` — `client/src/lib/github-urls.ts`.
- Підписи — `client/messages/en/blast.json`.
- `GET /repos/:id/index-state`, `POST /repos/:id/resync`; хуки `useRepoIntelStatus`, `useResyncRepoIntel`.
- Заглушка `get_blast_radius` у `mcp/src/tools/get-blast-radius.ts` + визначення в `mcp/src/tools/definitions.ts`.

## Критерії приймання

### P1 — обов'язкові

1. На вкладці Overview сторінки PR є блок Blast radius.
2. Зверху підсумок: скільки символів змінено, скільки в них викликачів, скільки ендпоінтів і кронів зачеплено.
3. Під кожним зміненим символом — його викликачі у форматі `файл:рядок`, під ними — ендпоінти, що від символа залежать.
4. На тестовому PR зі зміною спільного хелпера карта показує ≥ 2 справжніх викликачів і ≥ 1 HTTP-ендпоінт.
5. Клік на `файл:рядок` відкриває саме цей рядок у GitHub (blob за SHA, `#L<line>`).
6. Коли викликачів немає — зрозумілий текст замість порожнього екрана. Коли індекс неповний/недоступний — окрема
   позначка з причиною.
7. `get_blast_radius` у `devdigest-mcp` працює замість заглушки й повертає ту саму карту, що й блок на сторінці
   (викликає роут `GET /pulls/:id/blast`).

### P2 — бажані (ментор коментує)

1. Під час запиту читається готовий індекс, AST/імпортний граф не перебудовуються (видно в логах).
2. Відповідь роута проходить валідацію контрактом `BlastRadius`.
3. Мапінг плаского `callers` у згруповані `downstream` покрито юніт-тестом.
4. Основний сценарій не викликає LLM.
5. Файл, де символ оголошений, не потрапляє в його ж викликачі.
6. Ліміти беруться з `constants.ts`, а не зашиті в компонент.
7. `degraded` і `reason` доходять до інтерфейсу.
8. `get_blast_radius` за правилами лабораторної: короткий опис «коли викликати», зрозуміла схема аргументів, стисла
   відповідь, корисна помилка для невідомого PR, `readOnlyHint: true`.

### P3 — побажання (у межах цієї роботи)

1. Символи згортаються/розгортаються деревом.
2. Крони показані окремо від HTTP-ендпоінтів.
3. Символи відсортовані за `rank` (найважливіше зверху).
4. Поруч із позначкою неповного індексу — кнопка, що викликає `POST /repos/:id/resync`.
5. Підписи — з `client/messages/en/blast.json`, не зашиті в компонент.

### Поза межами (можна пізніше)

- Graph view із перемикачем Tree/Graph.
- Блок «Prior PRs touching these files» (потрібні дані з GitHub).
- Текстовий підсумок моделлю.
