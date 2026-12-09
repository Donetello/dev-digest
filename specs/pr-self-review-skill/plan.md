# План скіла `pr-self-review`

Статус: реалізовано 2026-12-07 (рівень A; фаза C не робилась) · відхилення від плану — у §9
Мета: скіл у `.claude/skills/pr-self-review/`, який перед відкриттям PR (або вручну) перевіряє всі локальні зміни
відносно базової гілки: кожен файл з diff рев'юють саме ті скіли, що його стосуються (UI-скіли — UI-файли,
backend-скіли — backend-файли). Хоча б один critical finding = вердикт `BLOCKED`, PR відкривати/мержити не можна.

Сам скіл цим документом не створюється — тут лише план.

## 1. Що є зараз (перевірено в репо)

- 12 скілів у `.claude/skills/`, каталог зі Scope (Backend / Frontend / Full-stack / Shared) — у `.claude/skills/README.md`.
- Сторонні скіли зафіксовані хешами в `skills-lock.json` → їхній frontmatter правити не можна, мапінг має жити окремо.
- Severity є не всюди й різна: `react-best-practices` має CRITICAL-теги, `security` — confidence-based, решта — без рівнів.
- Hooks уже є (`.claude/hooks/*.mjs`, Node, fail-open) і підключені в `.claude/settings.json` — gate робимо в тому ж стилі.
- 4 незалежні пакети: `client/` (UI), `server/`, `reviewer-core/` (backend), `e2e/`. База PR — `origin/main`.
- Do-not-touch: `server/src/db/migrations/**`, `*/src/vendor/**`.
- У планах `onion-architecture` (`specs/onion-architecture-skill/plan.md`) — це той «бекенд-скіл архітектури»; його ще немає,
  тож мапінг має підхоплювати нові скіли без переписування `SKILL.md`.
- CI (`.github/workflows/*`) уже ганяє тести й typecheck — скіл їх не дублює.

## 2. Обсяг

**Робить:** збирає diff → розкладає файли по скілах → запускає рев'ю → нормалізує severity → вердикт + звіт → gate.

**Не робить:** не виправляє знахідки сам (лише за окремим проханням), не запускає тести/лінт/typecheck (це CI),
не рев'юїть чужі PR (це сам продукт DevDigest), не оцінює код поза diff (старі проблеми — максимум як примітка).

## 3. Як це працює (5 кроків)

### Крок 1. Зібрати зміни — `scripts/collect-diff.mjs`
- База: `git merge-base HEAD origin/main` (аргумент `--base <ref>` для іншої гілки).
- «Усі відкриті зміни» = коміти гілки + staged + unstaged + untracked (не-ignored) файли.
- Вихід: JSON `{ base, head, diffHash, files: [{ path, status, addedLines: [[from,to]…] }] }`.
- Відсікає: lock-файли, `node_modules`, `dist`, бінарні/медіа, видалені файли (рев'ювати нічого).
- Do-not-touch шляхи не рев'юються по суті, але сам факт їх зміни — окрема перевірка (див. §5).
- Порожній diff → вердикт `PASS (нема змін)`, вихід.

### Крок 2. Розкласти файли по скілах — `routing.json` + `scripts/route.mjs`
Мапінг — окремий файл у скілі (дані, а не текст у `SKILL.md`): glob шляху + необов'язковий тригер по вмісту.

| Скіл | Файли (glob) | Додаткова умова |
|---|---|---|
| `react-best-practices` | `client/src/**/*.{tsx,ts}` (без `vendor/`) | — |
| `next-best-practices` | `client/src/app/**`, `client/next.config.mjs`, `client/src/**/*.tsx` | — |
| `frontend-ui-architecture` | `client/src/**` (без `vendor/`) | також на додані/перейменовані файли |
| `react-testing-library` | `client/src/**/*.test.{ts,tsx}`, `client/src/test/**` | — |
| `fastify-best-practices` | `server/src/app.ts`, `server/src/server.ts`, `server/src/modules/**/routes.ts`, `server/src/platform/**` | або імпорт `fastify` |
| `drizzle-orm-patterns` | `server/src/db/**`, `server/src/modules/**/repository.ts`, `server/drizzle.config.ts` | або імпорт `drizzle-orm` |
| `postgresql-table-design` | `server/src/db/schema*` | — |
| `onion-architecture` (коли з'явиться) | `server/src/**`, `reviewer-core/src/**` | — |
| `zod` | будь-який `*.ts(x)` | імпорт `zod` або шлях `vendor/shared` |
| `security` | увесь код + `.github/workflows/**`, `scripts/**`, `docker-compose.yml` | — |
| `typescript-expert` | `*.ts(x)` у `server/`, `reviewer-core/`, `client/`, `e2e/` | лише якщо змінено типи/generics/tsconfig (щоб не шуміти) |
| `mermaid-diagram`, `engineering-insights` | — | `review: false` (не рев'ю-скіли) |

Захист від дрейфу: `route.mjs` читає список папок `.claude/skills/*` і порівнює з `routing.json`. Скіл, якого немає
в мапінгу → попередження «unmapped skill» у звіті + fallback на Scope з `README.md`. Файл з diff, на який не
потрапив жоден скіл → у звіті як «не покрито» (не блокує).

### Крок 3. Рев'ю — паралельні субагенти, по одному на скіл
- Кожен субагент отримує: шлях до `SKILL.md` скіла, свій список файлів, diff цих файлів, схему знахідки. Лише читання.
- Скіли без жодного файлу не запускаються взагалі.
- Великий diff: файли одного скіла діляться на пачки (~15 файлів / ~1500 рядків diff).
- Схема знахідки: `{ skill, rule, file, line, severity, inDiff, evidence, fix }`.
- Знахідка мусить посилатися на конкретне правило скіла й рядок; `inDiff=false` (старий код) ніколи не блокує.

### Крок 4. Severity і вердикт — `references/severity.md` + `scripts/verdict.mjs`
Єдина шкала `critical / major / minor`, бо скіли говорять різними мовами. **Critical** — лише якщо на змінених рядках:
1. скіл сам позначає правило як CRITICAL (`react-best-practices`), або
2. вразливість із високою впевненістю (`security`: injection, витік секрету, обхід authz), або
3. втрата/псування даних чи зламана коректність (schema/міграції, транзакції, RSC-межа, що ламає збірку), або
4. порушення do-not-touch з `CLAUDE.md` (ручна правка міграцій, `vendor/shared` лише в одному пакеті).

Оскільки critical блокує, кожну таку знахідку перед вердиктом перевіряє окремий незалежний прохід
(«спростуй це»); непідтверджені понижуються до `major` з позначкою.

Вердикт: `BLOCKED` (≥1 підтверджений critical) або `PASS` (решта — список рекомендацій).
Дублікати між скілами (той самий файл+рядок) зливаються, лишається найвища severity.

### Крок 5. Звіт і gate
- Звіт у чат: вердикт, таблиця «скіл → файли → знахідки», critical зверху з `file:line` і способом виправлення,
  unmapped/непокрите.
- Артефакт `.claude/pr-self-review/verdict.json` (у `.gitignore`): `{ verdict, base, head, diffHash, counts, at }`.
- Після виправлень — повторний запуск; вердикт дійсний лише для того самого `diffHash`.

## 4. Запуск і заборона (найважливіше рішення)

Скіл сам себе «перед кожним PR» гарантовано не запустить — це робить hook, а не текст скіла.

| Рівень | Що блокує | Чого не ловить |
|---|---|---|
| **A. Hook `pr-review-gate.mjs`** (PreToolUse на Bash/PowerShell) | `gh pr create`, `gh pr merge`, `git merge`/`git push` у `main` з Claude: нема свіжого `PASS` для поточного `diffHash` → exit 2 з текстом «запусти /pr-self-review» | PR, відкритий руками у браузері чи з терміналу поза Claude |
| **B. Git `pre-push` hook** (скрипт установки) | будь-який `git push` гілки без свіжого `PASS` | обхід через `--no-verify`; потрібна установка на кожній машині |
| **C. GitHub commit status** `pr-self-review` (`gh api`) + branch protection на `main` | кнопку Merge на GitHub для всіх | потребує прав адміна репо й одноразового налаштування |

Рекомендація: **A обов'язково** (це і є «перед кожним відкриттям PR»), **C — другою фазою**, бо лише він реально
«забороняє мержити»; B пропускаємо (дублює A, легко обійти). Ручний запуск: `/pr-self-review [--base <ref>]`.

Gate fail-open на власних помилках (як наявні hooks), щоб не заклинити сесію; блокує лише за явного `BLOCKED`
або відсутнього/застарілого вердикту.

Ризики, вже зафіксовані в кореневому `INSIGHTS.md` (врахувати при реалізації):
- Проєктні скіли можуть не реєструватися в інструменті Skill (`Unknown skill`, запис 2026-11-23). Тому ручний запуск
  треба перевірити першим ділом; запасний шлях — gate-hook у тексті відмови прямо каже «прочитай
  `.claude/skills/pr-self-review/SKILL.md` і виконай кроки», а субагенти отримують шлях до `SKILL.md`, а не ім'я скіла.
- Hooks на Windows працюють лише у формі `command: "node"` + `args` і лише в довіреній папці; у недовіреній gate мовчки
  не спрацює — `SKILL.md` має це згадати, а eval-кейс «gate блокує» перевіряти в реальній сесії, не лише юніт-тестом скрипта.

## 5. Структура файлів

```
.claude/skills/pr-self-review/
  SKILL.md                 # процедура з 5 кроків, коротко; description з тригерами «open PR / create PR / self review»
  routing.json             # мапінг скіл → globs + content-тригери + review:false
  scripts/collect-diff.mjs
  scripts/route.mjs
  scripts/verdict.mjs
  references/severity.md   # рубрика critical/major/minor + приклади
  references/finding-schema.md
.claude/hooks/pr-review-gate.mjs
.claude/settings.json      # + запис PreToolUse для gate
.claude/skills/README.md   # + рядок у каталозі (Scope: Shared)
.gitignore                 # + .claude/pr-self-review/
```

Скрипти — Node `.mjs` без залежностей (Windows + наявна конвенція hooks), без bash.

## 6. Порядок реалізації

1. `collect-diff.mjs` + `route.mjs` + `routing.json`; перевірка на реальних гілках (`Module-L01`, `Module-L02`).
2. `references/severity.md`, схема знахідки, `verdict.mjs`.
3. `SKILL.md` (оркестрація субагентів, формат звіту) — через `skill-creator`, з eval-кейсами з §7.
4. `pr-review-gate.mjs` + запис у `settings.json` (рівень A).
5. Каталог у `README.md`, `.gitignore`, запис у `INSIGHTS.md` за потреби.
6. Фаза 2 (за рішенням): commit status + branch protection (рівень C).
7. Коли з'явиться `onion-architecture` — лише рядок у `routing.json`.

## 7. Критерії готовності (eval-кейси)

| Кейс | Очікування |
|---|---|
| Diff лише в `client/src/components/**` | запущені тільки frontend-скіли + `security`; жодного backend-скіла |
| Diff лише в `server/src/modules/*/routes.ts` | `fastify`, `security` (+`zod` за імпортом); жодного UI-скіла |
| Змішаний diff | кожен скіл бачить лише свої файли |
| Засіяний critical (SQL-injection у route / stored derived state у компоненті) | `BLOCKED`, знахідка з `file:line`, `gh pr create` заблоковано hook'ом |
| Та сама проблема в незміненому рядку | не блокує, примітка |
| Виправили й перезапустили | `PASS`, `gh pr create` проходить |
| Змінили файл після `PASS` | вердикт застарів, gate знову блокує |
| Лише `vendor/**` або lock-файли | рев'ю скілами не запускається; правка do-not-touch — critical |
| Порожній diff | `PASS (нема змін)` без субагентів |
| Нова папка скіла без запису в `routing.json` | попередження unmapped у звіті |

## 8. Відкриті питання

1. **Наскільки жорстка заборона?** Лише hook у Claude (A) чи ще й блок кнопки Merge на GitHub (C)? Від цього залежить фаза 2.
2. **Чи потрібен обхід?** Напр. `--waive "<причина>"`, який може дати лише користувач і який потрапляє у звіт/опис PR.
   Моя пропозиція: так, але тільки явною командою користувача, агент сам зняти блок не може.
3. **`typescript-expert` і `zod`** — запускати завжди на `*.ts` чи лише за тригерами (як у таблиці)? Завжди = дорожче й більше шуму.
4. **Вартість:** до ~8 паралельних субагентів на змішаному diff. Ок, чи обмежити (напр. об'єднати frontend-скіли в один прохід)?
5. Чи публікувати звіт у тіло PR (секція «Self-review: PASS, N рекомендацій»)?

## 9. Що вийшло інакше, ніж у плані (2026-12-07)

- **Лише ручний запуск:** `disable-model-invocation: true`. Gate-hook нічого не запускає сам — блокує й просить користувача виконати `/pr-self-review`.
- **Стан не в робочому дереві:** `manifest.json`, `plan.json`, `verdict.json` лежать у `<git-dir>/pr-self-review/`, тому `.gitignore` не чіпали, а скіл не змінює жодного файла проєкту.
- **Вердикти:** крім `PASS`/`BLOCKED` є `INCOMPLETE` (не всі пачки відревʼюено) і `STALE` (файли змінились під час ревʼю) — обидва gate теж блокує.
- **Файли:** схема знахідки й брифи субагентів — у `references/reviewer-brief.md` (замість `finding-schema.md`); спільний код скриптів і hook-а — `scripts/lib.mjs`.
- **Do-not-touch** визначає скрипт `route.mjs` детерміновано (без субагента): правка наявної міграції, вендорений код, `vendor/shared` лише в одній копії.
- **Вартість:** `security` не дивиться тести й іде пачками по 25 файлів; понад 12 пачок — скіл спершу питає користувача.
- **Обходу (waive) немає** — питання 2 з §8 лишилось відкритим. Питання 1 (блок кнопки Merge на GitHub) і 5 (звіт у тілі PR) — теж.
- Backend-тести (`server/test/**`, `reviewer-core/test/**`) не мають профільного скіла й показуються у звіті як непокриті.
