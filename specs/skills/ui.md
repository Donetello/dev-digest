# UI-контракт: Skills Lab

Джерело: 5 скріншотів (2026-12-07); Config і Preview звірено з оновленими скрінами (2026-12-08). Функціональні вимоги — [spec.md](spec.md). Тексти — англійською, через `messages/en/skills.json`.

## 1. Каркас сторінки `/skills/[id]?tab=…`
```
Breadcrumb: Skills Lab › Skills
┌ Skills  [+ Add Skill ▾] ┐┌ (icon) pr-quality-rubric [rubric] [v5]        [▷ Run on evals] ┐
│ [🔍 Search skills…]     ││ Config · Preview · Evals · Stats · Versions                     │
│ ┌ card (selected) ────┐ ││                                                                 │
│ │ ◆ name        [●]   │ ││  вміст вкладки                                                  │
│ │ description…        │ ││                                                                 │
│ │ [type] ✎ Manual     │ ││                                                                 │
│ │ 3 agents 71% pull 74% accept                                                              │
│ └─────────────────────┘ ││                                                                 │
└─────────────────────────┘└─────────────────────────────────────────────────────────────────┘
```
- Ліва колонка ~250 px, власний скрол; права — решта, власний скрол.
- Колір іконки/бейджа за type: rubric — синій, convention — зелений, security — червоний, custom — сірий (`SkillTypeBadge`).
- Джерело на картці: `✎ Manual`, `⇲ Extracted`, `🌐 Community`, `⇲ Imported` (`imported_file`).
- Вимкнений скіл — картка з opacity ~0.5, перемикач сірий.
- Активна вкладка — синє підкреслення.
- Шапка: бейдж версії з іконкою коміту (`⊸ v5`); **Run on evals** — звичайна активна кнопка (`▷`), клік відкриває вкладку Evals.

## 2. Add Skill (спліт-кнопка)
Клік по «+ Add Skill» → `/skills/new`. Шеврон → меню: **Create skill** · **Import from file…** · **Search community skills…**

## 3. Config
- Рядок: «Configuration» + бейдж `v5`; праворуч «Enabled» + перемикач.
- Поля по вертикалі на всю ширину: Name\* (mono), Description (без підказки під полем; плейсхолдер «Use when …: flag …»), Type (select, значення mono), Skill body\*. Зірочка обов'язкового поля — червона.
- Редактор body: шапка `📄 {name}.md` + бейдж `unsaved` (лише коли є зміни; макет показує саме цей стан) + праворуч `{n} tokens`; моно-шрифт, номери рядків, заголовки `#`/`##` — синім, решта тексту без підсвітки (і `**bold**` теж).
- Sticky-панель унизу: `Change note` (з'являється, якщо змінено body) · **Discard** · **Save**.

## 4. Preview
«Preview» / «Rendered as the reviewing agent receives it.» — темна картка з відрендереним markdown (h1, h2, списки, **bold**).

## 5. Evals
Порожній стан: «Evals for skills arrive in a later lab.» Кнопка «Run on evals» у шапці активна й веде сюди (`?tab=evals`); прогону не запускає.

## 6. Stats
- Ряд із 4 плиток: USED BY `3 agents` · PULL FREQUENCY `71%` · ACCEPT RATE `74%` + кільце · FINDINGS (30D) `96`.
- Дві картки: «AGENTS USING THIS SKILL» (рядок: іконка, ім'я агента, `Open`) і «FINDINGS BY CATEGORY» (пончик + легенда `● security 52`, кількості, без `$`).
- Немає даних — «—» у плитках і «No attributed findings yet» у картці категорій.

## 7. Versions
«Version history» + бейдж `5 versions`; підпис «Every save snapshots the body so eval runs stay reproducible against the exact text they scored.» Рядки: `[v5]` примітка / дата; поточна — зелений бейдж `● Current`; інші — `👁 Diff` і `↺ Restore`. Diff — модалка з unified diff (зелений/червоний фон рядків).

## 8. Search community skills (бокова панель справа, ~430 px, оверлей)
Заголовок + «Import vetted skills from public repos» + ✕. Пошук з очищенням. Чіпи: `All languages` (активний — синій) · `TypeScript` · `🏷 security` · `🏷 performance`. Картка: назва (mono), ★ зірки (жовті) праворуч, опис, `repo` + бейдж мови, кнопка `+ Import` → модалка прев'ю імпорту (§9).

## 9. Прев'ю імпорту (модалка, для файлу й спільноти)
Поля name / description / type (редаговані), рендер body, блок «Ignored files (not extracted, not executed)», жовтий банер довіри, кнопки **Cancel** / **Save skill**. Після збереження — перехід на новий скіл, бейдж «needs vetting», вимкнений.

## 10. Вкладка Skills у редакторі агента
Рядок: `⋮⋮` · ↑ ↓ · назва · бейдж type · перемикач (лінк) · Unlink; перетягується весь рядок (`⋮⋮` лише візуальний, з клавіатури — ↑/↓). Під списком — пояснення порядку й «{n} tokens active», нижче секція **Available skills** (фільтр + **Link** у кожному рядку) замість поповера «Link skill».
