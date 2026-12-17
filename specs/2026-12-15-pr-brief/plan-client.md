# PR Brief Implementation Plan - part 2: client (Tasks 7-10)

**This file is part 2 of one plan.** The entry point is `plan.md` next to it: its **Execution** (wave 2, lane B runs Tasks 7-10 from this file) and its **Verification** govern these tasks, and `verification.md` covers both files. Tasks keep the numbers T7-T10 of the whole plan.

**Goal:** on the Overview tab a reviewer presses Generate brief and gets a stored summary, risk areas and review focus; a press on a file opens it in Files changed.
**Spec:** `specs/2026-12-15-pr-brief/spec.md` (SPEC-03, approved), screen: `ui.md` next to it (sections 1-4 binding)
**Execution mode:** multi-agent (chosen by the owner, 2026-12-15); this file = wave 2, lane B
**Architecture (client part):** a `PrBriefCard` block in the PR route polls `GET /pulls/:id/brief` through `lib/hooks/brief.ts` and starts a generation with `POST`. A press on a file pushes `?tab=diff&file=&line=`; `PrDetailView` keeps the Overview state for Back; `DiffTab` opens, scrolls to and marks the target file and line. The server part (Tasks 1-6, `plan.md`) is built in parallel; this lane relies only on the contract of Task 1, already in `client/src/vendor/shared`.

**Assumptions** (accepted by the owner, 2026-12-15; the server ones A, B, G-I, K, N-P are in `plan.md`)
- C. The brief object is `PrBrief` of `@devdigest/shared`. The unused content of `client/messages/en/brief.json` is replaced by the texts of `ui.md`.
- D. `lib/toast.tsx` gets a `warning` kind (icon ⚠) for "File not in this PR's diff".
- E. A file card is `tabIndex={-1}`: the focus target after a jump (NFR-6).
- F. The jump is `router.push(url, { scroll: false })`; open risk, scroll and the key of the pressed control are kept in `PrDetailView` and restored after Back; a normal tab change stays `replace` and drops `file` and `line` (EC-31).
- J. Poll every 3 s while `generating`, else every 5 s (EC-23); at the end the Intent, PR detail, Smart Diff and Blast queries are invalidated (AC-21, AC-22).
- L. The uncommitted files of other work are not touched (none of them is in `client/`).
- M. Browser checks on the owner's dev stack on `Donetello/pomrok#12` (see `plan.md`, Verification).

## Requirements of this part
Text of the criteria: `spec.md`. The full table is in `plan.md`.

| ID | Tasks | Tests |
|---|---|---|
| AC-1, AC-2 | 8 | `PrBriefCard` + demonstration |
| AC-3, AC-52 | 7, 8 | `brief-texts`, `PrBriefCard` |
| AC-4 | 10 | `OverviewTab` |
| AC-7, AC-8, AC-21, AC-22 | 7, 8 | `hooks/brief`, `PrBriefCard` |
| AC-32 | 8 | `PrBriefCard` |
| AC-39 | 8 | demonstration |
| AC-41, AC-42, AC-45, AC-53, AC-54 | 8, 10 | `PrBriefCard`, `useBriefJump` + demonstration |
| AC-43, AC-44, AC-46, AC-55, AC-56 | 9, 10 | `DiffTab`, `FileCard`, `useBriefJump` + demonstration |
| NFR-1 | 7 | `hooks/brief` |
| NFR-5, NFR-6, NFR-7 | 8, 9 | names and status regions in tests; the rest by demonstration |

## Decisions
The owner, 2026-12-15, all as recommended (full list in `plan.md`). Those that shape this part:
- Execution -> multi-agent; this lane runs in parallel with the server lane.
- The answer of the server already holds only checked data: at most 5 risks with 1-3 files, 1-5 focus items, texts cut, `line` null or a finding line. The client shows what it gets, it does not filter.
- AC-11 -> a 429 of the POST is shown by the global error toast, nothing else changes.

## Skills the implementer will apply
| Skill | Files it governs in this part | Rules to follow | Open |
|---|---|---|---|
| `frontend-ui-architecture` | `client/src/**` | (6) Route-only code stays in the PR route (`_components/<Name>/`, helpers beside it); data only through `lib/hooks/brief.ts`; keys only from `query-keys.ts`; visible text only from `messages/en/brief.json`, word for word as in `ui.md` (`…`, `—`, `·`). | yes |
| `react-best-practices`, `next-best-practices` | `client/src/**/*.tsx` | (7) Nothing derivable in state; effects only for timers, focus, scroll and the address; under 200 lines per component. | no |
| `react-testing-library` | `client/**/*.test.tsx` | (8) Here: `fireEvent` and a stubbed `fetch` (no `userEvent`, no MSW), queries by role and name, `NextIntlClientProvider` with the real messages; `next/navigation` mocked as in `AgentsSidebar.test.tsx`. | no |
| accessibility (`ui.md`, NFR-5 to NFR-7) | new client files | (9) Text only in `--text-primary`, `--text-secondary`, `--accent-text`; never `--text-muted`, `--warn`, `--ok` as text; no `outline: none`; targets ≥ 24 x 24 px. (10) An unavailable button is `aria-disabled` and keeps focus; announcements stand in a `role="status"` region that exists from the first render. | no |
| `security`, `typescript-expert` | all new files | (5) Model text and file names are rendered only as React text: no `dangerouslySetInnerHTML`, no Markdown component, no link built from them. No `any`. | no |

## INSIGHTS applied
- `client` «Кнопка, що стає `disabled` від власного натискання, губить фокус клавіатури» -> rule 10 (`aria-disabled` + a check in `onClick`).
- `client` «Ключі запитів — лише з `lib/hooks/query-keys.ts`…» -> rule 6.
- `client` «Глобальний `MutationCache.onError` тостить кожну помилку мутації…» -> no own toast for a failed POST.
- `client` «Липкий заголовок під шапкою…» -> the scroll offset uses `--pr-header-h`, already measured by `useElementHeight`.
- `client` «UI-кит сам не проходить WCAG AA…» -> rule 9.
- `client` «Компонент із `useTranslations` ламає тести без `NextIntlClientProvider`» -> every component test wraps it.
- root «Вихідні файли у checkout мають CRLF» -> change files with Edit/Write only.

## Global Constraints
- Do not change `client/src/vendor/**` (both `shared` and `ui`) or `client/src/lib/feature-models.ts`: Task 1 owns them.
- Do not touch `server/**`, `.claude/**`, `CLAUDE.md`, `specs/**`, `mcp/`, `e2e/`, nor the uncommitted files of other work.
- Lint rules and `scripts/known-test-failures.json` are not edited. No new packages.
- Intent card, Blast radius card, Files changed and the other tabs behave as today, except for the arrival of Task 9.
- Each task writes its failing tests first (the `Verify:` example of every covered criterion plus the cases named), then the code. No test calls the real API.
- Implementers make no commits, pushes or pull requests.

## Tasks (part 2)

### Task 7: Hooks, texts, toast kind
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-3, AC-7, AC-8, AC-21, AC-22, AC-52, NFR-1
**Files:**
- Create: `client/src/lib/hooks/brief.ts`; `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/brief-texts.ts`
- Modify: `client/src/lib/hooks/query-keys.ts` (`prBrief`), `client/src/lib/hooks/index.ts`, `client/messages/en/brief.json` (replace, C), `client/src/lib/toast.tsx` (`warning`, D)
- Test: `client/src/lib/hooks/brief.test.tsx`, `.../PrBriefCard/brief-texts.test.ts`

**Consumes:** `GET /pulls/:id/brief` -> 200 `PrBriefState`; `POST /pulls/:id/brief`, no body -> 202 `PrBriefStarted`, 404, 422, 429 (types from `@devdigest/shared`, Task 1); `client/src/lib/hooks/onboarding-tour.ts` as the pattern; `compactAge` (`lib/format-date`), `formatCost(usd, { digits: 4 })` (`lib/format-cost`); `ui.md` sections 1-3 (binding)
**Produces:**
- `usePrBrief(prId)` (poll per J), `useGenerateBrief(prId)` (`mutate()`; after 202 `cancelQueries`, then `generating: true`, `last_failure: null` in the cache), `useBriefFollowUp(prId, state)` (when `generating` turns false or `brief.generated_at` changes: invalidate `prIntent`, `pull`, `prSmartDiff`, `prBlast`)
- `briefNotices(state, t, now)` -> ordered `{ id, text, action?: 'settings' }[]` of section 3; `sourceLine(brief, t)`; `generatedLabel(iso, t, now)`; `formatCount(n)` (`4,310` in every browser language)
- `notify.warning(message)`

- [x] Tests: the two poll intervals; a GET sent before the POST that answers `generating: false` later does not stop polling; a failed POST changes nothing; the follow-up invalidates the four keys once; GET only, never POST, on mount (NFR-1). Texts: every row of section 3 (both "failed" forms, the outdated precedence, each gap, the one-finding form of `findings_outdated`, `no_key` with its action), several at once in table order; every row of the table "Source line"; "just now" below a minute.
- [x] `t` in tests: `createTranslator` of `next-intl` with the real `brief.json`.
- [x] Run `pnpm exec vitest run src/lib/hooks/brief "src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard"` in `client` -> pass

### Task 8: The PR Brief block
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library`, `security` · **Covers:** AC-1, AC-2, AC-3, AC-7, AC-8, AC-32, AC-41, AC-42, AC-52, NFR-5, NFR-6, NFR-7
**Files:**
- Create in `client/src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard/`: `PrBriefCard.tsx`, `BriefRisks.tsx`, `BriefFocusList.tsx`, `BriefNotices.tsx`, `BriefStates.tsx`, `styles.ts`, `index.ts`
- Test: `.../PrBriefCard/PrBriefCard.test.tsx`

**Consumes:** `ui.md` sections 1-3 (binding); Task 7 hooks and texts; `IntentCard/` as the pattern; icons `Icon.FileText`, `RefreshCw`, `AlertTriangle`, `Shield`, `Database`, `AlertOctagon`, `Zap`, `Boxes`, `ListChecks` (`@devdigest/ui`)
**Produces:** `<PrBriefCard prId openRisk onToggleRisk onOpenFile />`; `openRisk: number | null`; `onOpenFile(target: { path: string; line: number | null; key: string })`; every control carries `data-brief-key={key}` (`focus-<i>`, `risk-<i>`, `risk-<i>-file-<j>`)

- [x] Tests: every state of section 1 (load skeleton without empty-state flash, load error with Retry, empty, first run, run with a brief, failed with and without a brief); a brief with risks of each severity and without risks; one explanation open at a time, second press closes; names "Open {path} in Files changed" (with `:line`) and "Why this is a risk: {title}"; the AC-32 strings stay literal text, no `a`, `img`, `strong` element; `Regenerate` is `aria-disabled` and keeps focus while running; the status region exists before generating and holds the start and end messages; after "Generate brief" disappears focus moves to the block (`tabIndex={-1}`); a press calls `onOpenFile` with path and line (AC-41, AC-42).
- [x] Long paths wrap (`overflow-wrap: anywhere`), never cut (EC-7). Below 480 px the risk boxes stack. Severity is a word beside the icon; icon colour follows severity.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/PrBriefCard"` in `client` -> pass

### Task 9: Arrival in Files changed
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-41, AC-43, AC-44, AC-46, AC-55, AC-56, EC-8 to EC-10, NFR-6
**Files:**
- Modify: `.../_components/DiffTab/DiffTab.tsx` (prop `target`), `.../DiffTab/_components/SmartDiffGroups/SmartDiffGroups.tsx` (open the group of the target), `client/src/components/diff-viewer/DiffViewer/DiffViewer.tsx`, `.../FileCard/FileCard.tsx`, `.../CodeLine/CodeLine.tsx` (target file and line), `client/src/app/globals.css` (highlight keyframes, `prefers-reduced-motion`)
- Test: `.../DiffTab/DiffTab.test.tsx`, `client/src/components/diff-viewer/FileCard/FileCard.test.tsx`

**Consumes:** `ui.md` section 4 (binding); `notify.warning` (Task 7); `--pr-header-h` on the content (`PrDetailView/useElementHeight.ts`); `AUTO_EXPAND_MAX_LINES` (200, `diff-viewer/constants.ts`) decides today which files start closed
**Produces:** `DiffTab` prop `target?: { path: string; line: number | null } | null`

- [x] Tests: a target in the collapsed Docs group and one with 300 changed lines -> group and file open (AC-43); the target card has the blue border and is focused; a line in the diff -> that row is marked, a line outside -> only the file (EC-9); a target not in `files` -> warning toast "File not in this PR's diff", nothing marked, list from the top (AC-56); Smart order loading -> the jump happens once the list is there (EC-10); a binary file -> the "no diff text" message (EC-8). jsdom has no `scrollIntoView`: guard it and spy on it.
- [x] Scroll: the card has `scroll-margin-top` = `--pr-header-h` + the group header height; scroll again once after findings or comments load (AC-41); `focus({ preventScroll: true })`. The highlight lasts about 2 s; with reduced motion no animation.
- [x] Run `pnpm exec vitest run DiffTab src/components/diff-viewer` in `client` -> pass

### Task 10: Overview, jump and return
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices`, `react-testing-library` · **Covers:** AC-4, AC-41, AC-42, AC-45, AC-53, AC-54, AC-55, AC-56, EC-11, EC-31
**Files:**
- Create: `.../_components/PrDetailView/useBriefJump.ts`
- Modify: `.../_components/OverviewTab/OverviewTab.tsx` (slot `brief`, full width above the cards), `.../_components/PrDetailView/PrDetailView.tsx` (brief slot, return state F, `target` for `DiffTab`, `setTab` drops `file` and `line`), `client/src/app/repos/[repoId]/pulls/[number]/helpers.ts` (`briefFileHref`, `readFileTarget`)
- Test: `.../PrDetailView/useBriefJump.test.tsx`, `.../OverviewTab/OverviewTab.test.tsx`, `.../pulls/[number]/helpers.test.ts`

**Consumes:** `PrBriefCard` (Task 8), `DiffTab` prop `target` (Task 9); `spec.md` **Contracts**, "Address of the page" (binding); today `setParam` in `PrDetailView` changes the tab with `router.replace` and Overview is unmounted on another tab; `AgentsSidebar.test.tsx` for mocking `next/navigation`
**Produces:** `briefFileHref(repoId, number, path, line)`; `readFileTarget(search): { path: string; line: number | null } | null` (`line` only a whole number ≥ 1 with a `file`); `useBriefJump({ files, repoId, number, tab })` -> `{ open(target), openRisk, setOpenRisk(next), returnState, discard() }`; the hook restores by itself when `tab` is `overview` again, `discard()` forgets the way back on a tab change by the user *(amended 2026-12-15 after the implementation, on the owner's decision "Fix the plan"; was `useBriefJump({ files, repoId, number })` -> `{ open(target), returnState, restore() }`)*

- [x] Tests: `src/a b.ts:61` -> `tab=diff`, the encoded path, `line=61` (AC-53); a file not in `pr.files` -> warning toast, no navigation (AC-45); a valid press -> `router.push(…, { scroll: false })`, return state saved; a tab change -> `replace` without `file` and `line` (EC-31); address parsing: no `file`, `line` without `file`, `line=0`, `line=x`; Overview shows the three cards with no brief, a running generation and a stored brief (AC-4).
- [x] After Back (tab is `overview` again and a return state exists): restore `openRisk`, `window.scrollTo` to the saved position once the brief is rendered, focus the `[data-brief-key]` control, then clear the state (AC-54). Pressing the same item again jumps again (EC-11).
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]"`, `pnpm typecheck`, `pnpm lint` in `client` -> pass

## Verification, risks, reviewers
See `plan.md`: **Verification** (one `verification.md` for Tasks 1-10; the browser demonstrations of AC-1, AC-2, AC-39, AC-41, AC-42, AC-44, AC-46, AC-54, NFR-5 to NFR-7 belong to this part), **Risks** (scroll and focus restore are proven only in the browser) and **For reviewers** (rendering as text, address parsing).
