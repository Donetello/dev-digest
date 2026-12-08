# Skills Lab — план реалізації M3 (імпорт файлу з прев'ю + панель спільноти)

> **Для агентів-виконавців:** обов'язковий суб-скіл — superpowers:subagent-driven-development (рекомендовано) або superpowers:executing-plans; виконувати по задачах. Кроки — чекбокси `- [ ]`.

**Мета:** скіл можна імпортувати з `.md` або `.zip` чи взяти з курованого каталогу спільноти. Перед збереженням показується прев'ю з банером довіри. Імпортований скіл зберігається вимкненим з бейджем «needs vetting», поки його не ввімкнуть уперше.

**Архітектура:**
- **Сервер:** чистий in-memory читач zip на `node:zlib` (`platform/zip-reader.ts`, без нових залежностей і без запису на диск). Розбір markdown із frontmatter — у `skills/domain.ts`. Use case `previewImport` у сервісі (нічого не зберігає), ендпоінт `POST /skills/import/preview`. Статичний каталог спільноти, ендпоінт `GET /skills/community`. Зберігання — наявний `POST /skills` з `source: 'imported_file' | 'community'`. Нова колонка `skills.vetted`.
- **Клієнт:** хуки `usePreviewSkillImport`/`useCommunitySkills`, модалка `ImportSkillModal` (спільна для файлу й спільноти), бокова панель `CommunityPanel`. Меню `AddSkillButton` стає робочим, `SkillCard` отримує бейдж.

**Стек:** Fastify 5 · Drizzle · Zod · `node:zlib` · vitest + testcontainers · Next.js 15 · TanStack Query v5 · next-intl · vitest + Testing Library.

**Специфікація:** [spec.md](spec.md) FR-16…FR-19, §7, §9, §10 (рішення 3–5) · [ui.md](ui.md) §2, §8, §9. Попередні — [plan.md](plan.md) (M1), [plan-m2.md](plan-m2.md).

## Глобальні обмеження
- Перед стартом прочитати `INSIGHTS.md` (корінь, `server/`, `client/`). Скіли: `onion-architecture`, `frontend-ui-architecture`, `react-testing-library`, `security`.
- **Без нових npm-залежностей.** `pnpm add` у `server/` ламається (кореневий INSIGHTS). Zip — власний читач на `node:zlib`, frontmatter — власний розбір.
- **Архів ніколи не розпаковується на диск і не виконується.** Модулі імпорту не імпортують `node:fs`, `node:child_process`, `node:worker_threads`, `node:vm`. Із zip читаються байти лише одного обраного markdown-файла, решта тільки перелічується в `ignored_files`.
- Ліміти:
  - файл ≤ **1 MB** (1 048 576 байт декодованого вмісту);
  - обраний `.md` після розпакування ≤ **1 MB** (`inflateRawSync` з `maxOutputLength`);
  - тіло скіла ≤ 20 000 символів (FR-2) — перевіряє збереження, прев'ю лише попереджає.

  Глобальний `bodyLimit` сервера — 1 MiB, тож маршрут прев'ю отримує власний `bodyLimit: 1_500_000` (base64 від 1 MB ≈ 1.4 MB).
- Помилки й попередження імпорту — **коди**, не англійський текст: 422 `validation_error` з `details.reason` ∈ `ImportErrorReason`, а `warnings[]` ∈ `SkillImportWarning`. Клієнт перекладає їх через `skills.json` (`importErrors.*`, `importPreview.warnings.*`).
- Імпортований скіл (`source ∈ {imported_file, community}`) зберігається з `enabled: false, vetted: false`, навіть якщо в запиті `enabled: true`. Перше ввімкнення ставить `vetted: true` назавжди. `PATCH` не приймає `source`.
- Каталог спільноти — статичний TS-модуль у сервері, без мережевих звернень (рішення §10.3). Тексти скілів у каталозі оригінальні, написані для цього проєкту; репозиторії — вигадані `devdigest-community/*`.
- `vendor/shared` — однакові правки в обох копіях. `check-shared-sync` зелений; для `knowledge.ts` — `--update-baseline`.
- Міграція — лише `pnpm db:generate` і `pnpm db:migrate`. `migrations/**` не редагувати.
- Перевірка сервера: `check-layers.mjs`, `pnpm lint`, `pnpm typecheck` — 0 нових порушень. Клієнт: `pnpm lint`, `pnpm typecheck` = 0 помилок (заготовка `ImportSkillModal` у M3 зникає).
- Тести компонентів мокають модулі хуків і питають елементи за ролями; `fireEvent`, без `act()` у тестах компонентів.
- Комітити лише за явним проханням користувача.

## Фокус рев'ю
1. **Zip із підступними іменами:** `../evil.sh`, `/abs/x.md`, `a/b/c/SKILL.md`, `__MACOSX/._SKILL.md` → такі записи лише в `ignored_files`. Обирається лише `SKILL.md` у корені або в одній теці першого рівня. Тест — Tasks 3, 4.
2. **Zip-бомба:** `SKILL.md` оголошує 1 KB, а розпаковується в 50 MB; або оголошений розмір > 1 MB → 422 `entry_too_large`, пам'ять не росте понад ліміт. Тест — Task 2.
3. **Не той вміст:** бінарний файл з розширенням `.md`, `.zip`, що не є zip, zip із шифруванням чи zip64, порожній файл → 422 з кодом (`not_utf8`, `not_a_zip`, `encrypted`, `unsupported_zip`, `empty`), а не 500. Тест — Tasks 2, 4.
4. **Колізія імені:** назва вже є (`edge-cases`), або вже зайнята й підказка (`edge-cases-2` є → `edge-cases-3`) → помилка біля поля з кнопкою підказки. Сервер усе одно відповідає 409 на гонку, модалка показує це біля поля. Тест — Tasks 6, 7.
5. **Життєвий цикл «needs vetting»:**
   - імпорт з `enabled: true` у запиті → збережено вимкненим;
   - перше ввімкнення знімає бейдж;
   - повторне вимкнення бейдж не повертає;
   - `PATCH { source }` не змінює джерело;
   - `POST /skills { source: 'extracted' }` → 422.

   Тест — Task 1.

---

### Task 1: «Needs vetting» і джерело імпорту під час створення

**Files:**
- Modify: обидві `vendor/shared/contracts/knowledge.ts`
- Modify: `server/src/db/schema/skills.ts` (+ згенерована міграція `0015_*.sql`)
- Modify: `server/src/modules/skills/{domain,repository,schemas,service}.ts`
- Modify: `client/src/test/skills-fixtures.ts` (+ `needs_vetting`)
- Test: `server/test/{contracts.test.ts,skills-domain.test.ts,skills-service.test.ts,skills-routes.it.test.ts}`

**Interfaces:**
- Produces (contracts):
  - `Skill` += `needs_vetting: z.boolean()`
  - `ImportedSkillSource = z.enum(['imported_file', 'community'])`
  - `CreateSkillInput` лишається; новий `CreateSkillRequest = CreateSkillInput.extend({ source: ImportedSkillSource.optional() })` (`UpdateSkillInput` від нього **не** походить)
- Produces (server):
  - колонка `vetted: boolean('vetted').notNull().default(true)`; наявні рядки — `true`
  - `SkillRecord.vetted: boolean`
  - `newSkill(input: { name; description; type; body; enabled?: boolean; source?: 'imported_file' | 'community' }): NewSkill & { vetted: boolean }`:
    - без `source` → `source: 'manual'`, `vetted: true`, `enabled: input.enabled ?? true`;
    - з `source` → `enabled: false`, `vetted: false`.
  - `planSkillUpdate`: якщо `input.enabled === true && !current.vetted` → `patch.vetted = true`.
  - `CreateSkillBody = <поточна>.extend({ source: ImportedSkillSource.optional() })`. `UpdateSkillBody` будується з поточної версії **без** `source` (окрема змінна `SkillFields`).
  - `toSkillDto(...).needs_vetting = !s.vetted`

- [ ] **Step 1: Тести (падають).**
  - Domain:
    - `newSkill({..., source: 'community', enabled: true })` → `{ enabled: false, vetted: false, source: 'community' }`;
    - без `source` → `{ source: 'manual', vetted: true, enabled: true }`;
    - `planSkillUpdate({ ...current, vetted: false }, { enabled: true }).patch` → `{ enabled: true, vetted: true }`;
    - для `vetted: true` → `{ enabled: true }`;
    - `{ enabled: false }` з `vetted: false` → без `vetted`.
  - Contracts: `Skill` без `needs_vetting` не парситься; `CreateSkillRequest.parse({ ..., source: 'extracted' })` кидає помилку.
  - Routes (it):
    - `POST /skills { …, source: 'imported_file', enabled: true }` → 201, `enabled: false`, `needs_vetting: true`, `source: 'imported_file'`;
    - `PATCH { enabled: true }` → `needs_vetting: false`;
    - `PATCH { enabled: false }` → `needs_vetting` лишається `false`;
    - `PATCH { source: 'community' }` → `source` не змінився;
    - `POST { source: 'extracted' }` → 422;
    - ручний `POST` без `source` → `needs_vetting: false`.

    Наявний тест «source and version in the body are ignored» переписати: `version` ігнорується, `source: 'manual'` за замовчуванням.
- [ ] **Step 2:** `pnpm exec vitest run test/skills-domain.test.ts test/contracts.test.ts` → FAIL.
- [ ] **Step 3:** Контракти (обидві копії, `--update-baseline`). Колонка → `pnpm db:generate` → перевірити, що SQL — лише `ADD COLUMN "vetted" boolean DEFAULT true NOT NULL` → `pnpm db:migrate`. Domain, мапінг у репозиторії (insert/update/select), schemas, service.create через `newSkill`. Клієнтські фікстури: s1/s2 `needs_vetting: false`, s3 `true`.
- [ ] **Step 4:** Тести → PASS; `pnpm exec vitest run .it.test` для `skills-*`; `pnpm typecheck` і `pnpm lint` в обох пакетах, `check-layers`.
- [ ] **Step 5: Commit** `feat(skills): imported skills start disabled and need vetting`

### Task 2: In-memory читач zip

**Files:**
- Create: `server/src/platform/zip-reader.ts`
- Create: `server/test/helpers/zip-builder.ts` (лише для тестів: збирає zip з `deflateRawSync` і `zlib.crc32`)
- Test: `server/test/zip-reader.test.ts`

**Interfaces:**
- Produces:
  - `type ZipEntry = { name: string; method: number; compressedSize: number; size: number; offset: number; encrypted: boolean; isDir: boolean }`
  - `listZipEntries(buf: Buffer): ZipEntry[]` — читає End of Central Directory (шукає з кінця, коментар ≤ 65 535) і центральний каталог. Сам вміст записів не читає.
  - `readZipEntry(buf: Buffer, entry: ZipEntry, maxBytes: number): Buffer` — читає локальний заголовок за `offset`, потім `stored` (0) як є або `deflate` (8) через `inflateRawSync(data, { maxOutputLength: maxBytes })`.
  - `class ZipError extends Error { reason: 'not_a_zip' | 'unsupported_zip' | 'encrypted' | 'entry_too_large' }`:
    - zip64 / мульти-диск / інший метод → `unsupported_zip`;
    - біт шифрування → `encrypted`;
    - `size > maxBytes` або переповнення інфляції → `entry_too_large`;
    - немає EOCD або зміщення поза буфером → `not_a_zip`.
- `zip-builder.ts`: `buildZip(entries: { name: string; data: Buffer | string; method?: 0 | 8; declaredSize?: number; encrypted?: boolean; corrupt?: boolean }[]): Buffer`.

- [ ] **Step 1: Тести (падають).**
  - `listZipEntries` повертає імена й розміри для `[SKILL.md (deflate), run.sh (stored), docs/ (dir)]`.
  - `readZipEntry` повертає точні байти для stored і deflate.
  - Zip-бомба: 50 MB нулів, стиснених deflate, з `declaredSize: 1024`, `maxBytes = 1 MB` → `ZipError('entry_too_large')`.
  - `size` у каталозі > `maxBytes` → `entry_too_large` до будь-якої інфляції.
  - Сміття `Buffer.from('hello')` → `not_a_zip`; зашифрований запис → `encrypted`; метод 12 (bzip2) → `unsupported_zip`.
  - Пошкоджений запис (`corrupt: true`), який не читається, не заважає `listZipEntries` і читанню сусіднього.
- [ ] **Step 2:** `pnpm exec vitest run test/zip-reader.test.ts` → FAIL.
- [ ] **Step 3:** Реалізувати (лише `node:zlib` і `Buffer`).
- [ ] **Step 4:** PASS. `check-layers`: `platform` не імпортує модулі.
- [ ] **Step 5: Commit** `feat(platform): in-memory zip reader with size limits`

### Task 3: Розбір файла скіла (domain)

**Files:**
- Modify: `server/src/modules/skills/domain.ts`
- Test: `server/test/skills-import-domain.test.ts`

**Interfaces:**
- Produces (у контрактах, обидві копії):
  - `SkillImportWarning = z.enum(['frontmatter_broken', 'name_from_heading', 'name_adjusted', 'name_missing', 'description_missing', 'description_too_long', 'type_unknown', 'body_too_long'])`
  - `ImportErrorReason = z.enum(['empty', 'too_large', 'unsupported_type', 'not_utf8', 'not_a_zip', 'unsupported_zip', 'encrypted', 'entry_too_large', 'no_markdown', 'ambiguous_markdown'])`
- Produces (domain):
  - `parseSkillMarkdown(text: string): { name: string; description: string; type: SkillType; body: string; warnings: SkillImportWarning[] }`:
    - знімає BOM, нормалізує CRLF;
    - frontmatter — лише рядки `key: value` (лапки знімаються), ключі `name`, `description`, `type`;
    - немає закриваючого `---` або є рядок не `key: value` → `frontmatter_broken`, name/description порожні, type `custom`. Body — після закриваючого `---`, а без нього — увесь текст без першого рядка;
    - name з frontmatter не відповідає `^[a-z0-9][a-z0-9-]*$` → `slugifySkillName` + `name_adjusted`;
    - name немає → з першого `# ` заголовка (`name_from_heading`), інакше `''` + `name_missing`;
    - невідомий type → `custom` + `type_unknown`;
    - `description` порожній → `description_missing`, > 300 → `description_too_long`;
    - body > 20 000 → `body_too_long`.
  - `slugifySkillName(s: string): string` — нижній регістр, `[^a-z0-9]+` → `-`, без `-` на краях, ≤ 64.
  - `pickSkillEntry(names: string[]): { pick: string; ignored: string[] } | { error: 'no_markdown' | 'ambiguous_markdown' }`. Кандидати — імена без `..`, без провідного `/`, не в `__MACOSX/`, глибина ≤ 1 теки:
    1. рівно один `SKILL.md` (без урахування регістру) у корені → він; інакше рівно один `*/SKILL.md` першого рівня → він;
    2. інакше рівно один `*.md` у корені → він;
    3. жодного `.md` → `no_markdown`; кілька без `SKILL.md` → `ambiguous_markdown`.

    `ignored` = усі імена, крім обраного (теки теж, для повноти списку).

- [ ] **Step 1: Тести (падають).**
  - `parseSkillMarkdown` на тексті з `docs/skills/test-quality/edge-cases.md` → name `edge-cases`, type `rubric`, body починається з `# Missing edge cases`, `warnings: []`.
  - Без frontmatter: `# PR Quality Rubric\n…` → name `pr-quality-rubric`, `['name_from_heading', 'description_missing']`.
  - Незакритий `---` → `frontmatter_broken`, name `''`.
  - `name: "My Skill"` → `my-skill` + `name_adjusted`; `type: weird` → `custom` + `type_unknown`; CRLF і BOM дають той самий результат, що й LF.
  - `pickSkillEntry`:
    - `['SKILL.md', 'run.sh', 'lib/x.js']` → pick `SKILL.md`;
    - `['pack/SKILL.md', 'pack/a.md']` → `pack/SKILL.md`;
    - `['a.md', 'b.md']` → `ambiguous_markdown`;
    - `['run.sh']` → `no_markdown`;
    - `['../SKILL.md', '/SKILL.md', 'a/b/SKILL.md', '__MACOSX/._SKILL.md', 'notes.md']` → pick `notes.md`, решта в `ignored`.
- [ ] **Step 2:** FAIL. **Step 3:** реалізувати. **Step 4:** PASS, `check-layers` (domain без npm крім zod).
- [ ] **Step 5: Commit** `feat(skills): parse skill markdown and pick the archive entry`

### Task 4: Use case прев'ю й маршрут

**Files:**
- Modify: `server/src/modules/skills/{service,schemas,routes}.ts`
- Test: `server/test/skills-service.test.ts` (прев'ю), `server/test/skills-import.it.test.ts` (new), `server/test/skills-import-isolation.test.ts` (new)

**Interfaces:**
- Consumes: `listZipEntries`/`readZipEntry`/`ZipError` (Task 2), `parseSkillMarkdown`/`pickSkillEntry` (Task 3).
- Produces (contracts):
  - `ImportSkillFileInput = { file_name: string; content_base64: string }` (`file_name` ≤ 255)
  - `SkillImportPreview = { name; description; type: SkillType; body; warnings: SkillImportWarning[]; ignored_files: string[] }`
- Produces (server):
  - Domain: `type SkillImportDraft = ReturnType<typeof parseSkillMarkdown> & { ignoredFiles: string[] }`; schemas: `toSkillImportPreviewDto(d: SkillImportDraft): SkillImportPreview`.
  - `SkillsService.previewImport(input: { fileName: string; content: Buffer }): SkillImportDraft`. Порожній буфер → `empty`; > 1 MB → `too_large`. Розширення (без урахування регістру): `.md` → розбір; `.zip` → `pickSkillEntry` + `readZipEntry`; інше → `unsupported_type`. Невалідний UTF-8 (`new TextDecoder('utf-8', { fatal: true })`) → `not_utf8`. `ZipError` мапиться на свій `reason`. Усе — `ValidationError('Import failed', { reason })`.
  - `POST /skills/import/preview` з `{ bodyLimit: 1_500_000 }`, тіло `ImportSkillFileInput`, відповідь `SkillImportPreview`. Нічого не пише в БД.

- [ ] **Step 1: Тести (падають).**
  - Service (hermetic): `.md` → поля з frontmatter; zip `[SKILL.md, scripts/run.sh, bin/tool.exe]` → `ignored_files: ['bin/tool.exe', 'scripts/run.sh']` (відсортовані); `.txt` → `unsupported_type`; 1 MB + 1 байт → `too_large`; `0xff 0xfe …` як `.md` → `not_utf8`.
  - **«Нічого, крім markdown, не розпаковується»:** у zip поряд із `SKILL.md` лежить `payload.bin`, позначений `corrupt: true` (deflate, що не розпаковується). Прев'ю успішне, тож сусідній запис не читався.
  - **Ізоляція** (`skills-import-isolation.test.ts`): вихідні тексти `platform/zip-reader.ts`, `modules/skills/domain.ts` і `modules/skills/service.ts` не містять `node:fs`, `'fs'`, `child_process`, `worker_threads`, `node:vm`.
  - Route (it):
    - base64 `.md` → 200 з полями;
    - zip → `ignored_files`;
    - файл 1 MB (base64 ≈ 1.4 MB) не впирається в глобальний ліміт → 200 або доменний код, але не 413;
    - `GET /skills` після прев'ю — кількість скілів не змінилась;
    - невалідний base64 / порожній `file_name` → 422.
- [ ] **Step 2:** FAIL. **Step 3:** реалізувати. **Step 4:** PASS, lint, typecheck, layers.
- [ ] **Step 5: Commit** `feat(skills): import preview for .md and .zip files`

### Task 5: Каталог спільноти

**Files:**
- Create: `server/src/modules/skills/community-catalog.ts`
- Modify: `server/src/modules/skills/{domain,service,schemas,routes}.ts`
- Test: `server/test/skills-domain.test.ts` (фільтр), `server/test/skills-import.it.test.ts` (маршрут)

**Interfaces:**
- Produces (contracts): `CommunitySkill` += `tags: z.array(z.string())`, `type: SkillType`, `body: z.string()`.
- Produces (server):
  - Domain: `type CommunitySkillRecord = { name: string; repo: string; stars: number; lang: string; desc: string; tags: string[]; type: SkillType; body: string }` (форма збігається з `CommunitySkill`, DTO — `toCommunitySkillDto`).
  - `COMMUNITY_SKILLS: CommunitySkillRecord[]` — 6 записів з оригінальними тілами (10–25 рядків, без frontmatter):

    | name | repo | lang | stars | type | tags |
    |---|---|---|---|---|---|
    | `sql-injection-gate` | `devdigest-community/security-pack` | `TypeScript` | 412 | security | security |
    | `secrets-in-logs` | `devdigest-community/security-pack` | `Any` | 287 | security | security |
    | `n-plus-one-queries` | `devdigest-community/perf-pack` | `TypeScript` | 356 | rubric | performance |
    | `hot-path-allocations` | `devdigest-community/perf-pack` | `Any` | 198 | rubric | performance |
    | `react-hook-deps` | `devdigest-community/react-pack` | `TypeScript` | 241 | convention | react |
    | `python-exception-hygiene` | `devdigest-community/python-pack` | `Python` | 133 | convention | python |
  - `filterCommunitySkills(list, { q?: string; lang?: string; tag?: string }): CommunitySkillRecord[]`:
    - `q` — без урахування регістру, по name, desc, repo, tags;
    - `lang` — точний збіг без урахування регістру; `Any` збігається з будь-якою мовою;
    - `tag` ∈ `tags`;
    - порядок — за `stars` спадно.
  - `GET /skills/community?q=&lang=&tag=` → `CommunitySkill[]` (query-схема: рядки ≤ 100, необов'язкові).

- [ ] **Step 1: Тести (падають).**
  - `filterCommunitySkills(COMMUNITY_SKILLS, {})` дає 6 записів у порядку зірок;
  - `{ lang: 'typescript' }` → TypeScript + Any (5);
  - `{ tag: 'security' }` → 2;
  - `{ q: 'N+1' }` → `n-plus-one-queries`;
  - кожен запис проходить `CreateSkillBody` (name-шаблон, description ≤ 300, body ≤ 20 000);
  - маршрут `?tag=performance` → 2 і поле `body` присутнє.
- [ ] **Step 2–4:** FAIL → реалізувати → PASS.
- [ ] **Step 5: Commit** `feat(skills): curated community skill catalog`

### Task 6: Клієнт — константи, хуки, хелпери імпорту

**Files:**
- Create: `client/src/app/skills/constants.ts` += `SKILL_TYPE_OPTIONS`, `SKILL_NAME_PATTERN`, `SKILL_LIMITS` (перенести з `ConfigTab/constants.ts`: тепер їх читають ConfigTab і ImportSkillModal; ConfigTab імпортує з маршруту)
- Create: `client/src/app/skills/helpers.ts` += `freeSkillName`, `checkImportFile`
- Modify: `client/src/lib/hooks/skills.ts`, `client/src/lib/hooks/query-keys.ts` (+ тест)
- Test: `client/src/app/skills/helpers.test.ts`, `client/src/lib/hooks/skills.test.tsx`

**Interfaces:**
- Produces:
  - `freeSkillName(name: string, taken: ReadonlySet<string>): string` — `name`, якщо вільне; інакше перше вільне `name-2`, `name-3`, … (з обрізанням бази, щоб уміститись у 64).
  - `checkImportFile(file: { name: string; size: number }): ImportErrorReason | null` — `.md`/`.zip` без урахування регістру, `size === 0` → `empty`, `> 1_048_576` → `too_large`.
  - `queryKeys.communitySkills(q: string, lang: string | null, tag: string | null)` → `["community-skills", q, lang, tag]`
  - `usePreviewSkillImport()` → `useMutation<SkillImportPreview, ApiError, ImportSkillFileInput>` (`POST /skills/import/preview`)
  - `useCommunitySkills(filter: { q: string; lang: string | null; tag: string | null }, enabled: boolean)` → `useQuery<CommunitySkill[]>`; параметри в URL через `URLSearchParams`, порожні пропускаються.
  - `useCreateSkill` приймає `CreateSkillRequest` (з `source`).

- [ ] **Step 1: Тести (падають).**
  - `freeSkillName('edge-cases', {'edge-cases','edge-cases-2'}) === 'edge-cases-3'`; ім'я з 64 символів + зайнято → результат ≤ 64.
  - `checkImportFile({ name: 'A.ZIP', size: 10 }) === null`; `.txt` → `unsupported_type`; `0` → `empty`; `1_048_577` → `too_large`.
  - Хук: `useCommunitySkills({ q: 'n+1', lang: null, tag: 'performance' })` робить `GET /skills/community?q=n%2B1&tag=performance`.
- [ ] **Step 2–4:** FAIL → реалізувати → PASS; наявні тести ConfigTab зелені після переносу констант.
- [ ] **Step 5: Commit** `feat(skills): client import hooks and helpers`

### Task 7: `ImportSkillModal`

**Files:**
- Create: `client/src/app/skills/_components/ImportSkillModal/{ImportSkillModal.tsx,styles.ts,ImportSkillModal.test.tsx}` (`index.ts` вже є)
- Modify: `client/messages/en/skills.json` — `importPreview.*` (title, subtitle, trustBanner — дослівно з FR-17, ignoredTitle «Ignored files (not extracted, not executed)», warnings.<код>, nameTaken «{name} already exists.», useName «Use {name}», cancel, save), `importErrors.<код>`

**Interfaces:**
- Consumes: `useCreateSkill`, `useSkills` (зайняті імена), `freeSkillName`, константи маршруту, `Modal`, `Markdown` (клас-обгортка `skill-preview`), `useToast`, `useRouter`.
- Produces: `ImportSkillModal({ preview, source, onClose }: { preview: SkillImportPreview; source: 'imported_file' | 'community'; onClose: () => void })`.
  - Поля name / description / type — редаговані, підписані `<label>`, валідація як у ConfigTab.
  - Зайняте ім'я (порівняння без урахування регістру) → помилка в `{id}-message` з `role=alert` і кнопкою `Use {free}`, Save неактивна.
  - Body > 20 000 символів (попередження `body_too_long`) → лічильник токенів червоний, Save неактивна з поясненням (§7): тіло в модалці не редагується, тож такий скіл треба скоротити до імпорту.
  - `warnings` — список перекладених кодів; рендер body; `ignored_files` — список (секція лише якщо непорожній); банер довіри `role="note"`.
  - Save → `createSkill.mutate({ name, description, type, body, source })`: успіх → `router.push('/skills/' + id)` і `onClose()`; 409 → помилка біля name; інше → toast.

- [ ] **Step 1: Тести (падають).**
  1. «показує прев'ю з банером, ігнорованими файлами й попередженнями»: поля заповнені з `preview`; є `role="note"` з текстом банера; список `Ignored files…` має `scripts/run.sh`; попередження `name_from_heading` показане перекладеним.
  2. «зайняте ім'я → підказка, Save неактивна, підказка застосовується»: `useSkills` має `edge-cases` і `edge-cases-2`, прев'ю `edge-cases` → `toHaveAccessibleDescription` з `already exists`, Save `disabled`; клік `Use edge-cases-3` → поле = `edge-cases-3`, Save активна.
  3. «задовге тіло блокує Save»: прев'ю з `body_too_long` → Save `disabled`, видно пояснення.
  4. «Save створює вимкнений імпорт і відкриває його; 409 — біля поля»: `mutate` викликано з `source: 'community'`, на успіх `push('/skills/new-id')`; на `ApiError(409)` → помилка біля name.
- [ ] **Step 2–4:** FAIL → реалізувати → PASS. `pnpm typecheck` = 0 помилок.
- [ ] **Step 5: Commit** `feat(skills): import preview modal`

### Task 8: Панель спільноти, меню Add Skill, бейдж

**Files:**
- Create: `client/src/app/skills/_components/CommunityPanel/{CommunityPanel.tsx,styles.ts,index.ts,CommunityPanel.test.tsx}`
- Modify: `client/src/app/skills/_components/AddSkillButton/AddSkillButton.tsx` (+ новий `AddSkillButton.test.tsx`)
- Modify: `client/src/app/skills/_components/SkillCard/SkillCard.tsx` (+ тест) — бейдж `card.needsVetting`
- Modify: `client/messages/en/skills.json` — `community.*` (title, subtitle «Import vetted skills from public repos», search, clear, chips: allLanguages, typescript, security, performance, import, empty, loadError); прибрати `page.menu.comingSoon`

**Interfaces:**
- Consumes: `useCommunitySkills`, `usePreviewSkillImport`, `checkImportFile`, `fileToBase64`, `ImportSkillModal`, `Drawer` (або `Modal`) з `@devdigest/ui`, `Chip`.
- Produces:
  - `CommunityPanel({ onClose, onImport }: { onClose: () => void; onImport: (skill: CommunitySkill) => void })` — пошук з кнопкою очищення. Чіпи — одна група з одним вибором: `all` | `lang:TypeScript` | `tag:security` | `tag:performance`. Картки: `<ul aria-label={title}>`, у кожній назва, ★ зірки, опис, repo, бейдж мови й кнопка `Import {name}`. Стани: скелет, помилка з retry, «нічого не знайдено».
  - `AddSkillButton`:
    - **Import from file…** — прихований `<input type="file" accept=".md,.zip">`; `checkImportFile` → помилка → toast `importErrors.<код>`; інакше `preview.mutate({ file_name, content_base64 })`;
    - 422 з `details.reason` → toast відповідного коду;
    - успіх → `ImportSkillModal` з `source: 'imported_file'`;
    - **Search community skills…** → `CommunityPanel`. `onImport(skill)` закриває панель і відкриває модалку з прев'ю `{ name, description: desc, type, body, warnings: [], ignored_files: [] }` і `source: 'community'`.

    Обидва пункти спершу проходять `canLeave()`.
  - `SkillCard`: `skill.needs_vetting` → бейдж `needs vetting` біля джерела.

- [ ] **Step 1: Тести (падають).**
  - CommunityPanel:
    - клік чіпа `security` → `useCommunitySkills` викликано з `{ tag: 'security' }`;
    - введення `n+1` → з `q: 'n+1'`;
    - `Import n-plus-one-queries` → `onImport` з цим записом;
    - порожній результат → `community.empty`.
  - AddSkillButton:
    - вибір файла `skill.md` (`fireEvent.change` на input з `File`) → `preview.mutate` з `file_name: 'skill.md'` і base64 вмісту;
    - відповідь показує діалог з банером довіри;
    - файл `x.exe` → toast `importErrors.unsupported_type`, `mutate` не викликано;
    - пункт меню спільноти відкриває панель; `Import` у ній відкриває модалку з `source: 'community'`.
  - SkillCard: бейдж є для `needs_vetting: true` і відсутній для `false`.
- [ ] **Step 2–4:** FAIL → реалізувати → PASS. `pnpm lint`, `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(skills): community panel and working Add Skill menu`

### Task 9: Документи, повні прогони, жива перевірка

**Files:**
- Modify: `specs/skills/spec.md`:
  - FR-17: коди попереджень і помилок; `SKILL.md` у корені або в теці першого рівня;
  - FR-18: прев'ю спільноти будується з запису каталогу на клієнті, без серверного прев'ю;
  - FR-19: перевірка імені на клієнті за `useSkills`, 409 як запасний варіант;
  - §2: колонка `vetted`;
  - §7 «Порожній список скілів»: порожній стан лишає Create, а Import доступний із меню Add Skill у сайдбарі, який видно й при порожньому списку.
- Modify (через skill `engineering-insights`): `server/INSIGHTS.md`, `client/INSIGHTS.md` — лише суттєве

- [ ] **Step 1:** Оновити рядки специфікації.
- [ ] **Step 2: Повні прогони.**
  - `cd server && pnpm test` — нових падінь немає (8 відомих Windows-тестів);
  - `cd client && pnpm test`;
  - обидва `pnpm lint` і `pnpm typecheck` (клієнт — 0 помилок);
  - `check-layers.mjs`, `check-shared-sync.mjs`.
- [ ] **Step 3: Живий сценарій** у вбудованому браузері (:3000/:3001):
  1. Add Skill ▾ → Import from file… Файл `docs/skills/test-quality/over-mocking.md`: ім'я зайняте → підказка `over-mocking-2` → Save. Скіл вимкнений, з бейджем «needs vetting».
  2. Zip з `SKILL.md` і `run.sh` (зібрати в scratchpad через `Compress-Archive`): `run.sh` у списку ігнорованих.
  3. Search community skills… → чіп `security` → Import `sql-injection-gate` → Save → скіл вимкнений, з бейджем; перемикач ON → бейдж зник.
  4. Видалити створені скіли.
- [ ] **Step 4:** Підсумок і відхилення — у `.superpowers/sdd/plan/progress.md`.
- [ ] **Step 5: Commit** `docs(skills): M3 decisions in spec`
