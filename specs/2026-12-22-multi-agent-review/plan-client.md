# Multi-Agent Review Implementation Plan - client (Tasks 9-17)

**Goal:** the agent picker on the PR page, Configure run, the results page (Columns, Tabs, "Where agents disagree") and the ways back to earlier runs.
**Spec:** `spec.md` in this folder (SPEC-05, approved with amendment 1); screens: `ui.md` (binding: every text, state and control of a section named under **Consumes** is built)
**Part of:** `plan.md` in this folder (requirements, decisions, execution, verification for the main session). This file is enough to implement Tasks 9-17: do not read `plan.md`.
**Lanes:** wave 2, lane B = Tasks 9-13; wave 3 = Tasks 14-17, after the main session has moved four paths (Task 14). Parallel to Tasks 9-13 another implementer changes `server/**`.

**Assumptions** (announced to the owner on 2026-12-22, no objection)
- I. The results page polls every 2.5 s while the run is running. "cost unknown for {k}" counts finished agents only.
- J. The PR title comes from the PR list of the repository; a PR missing there shows only its number.
- K. View, agent, finding and open trace of the results page live in the address (`?view=tabs&agent=<run_id>&finding=<id>&trace=<run_id>`, changed with `router.replace`). Configure run takes `?pr=<number>&agents=<id,id>`.
- L. The agent menu, Recent runs and the PR search are own small components: the kit's `Dropdown` and `SearchableSelect` lack Escape or cannot be opened from the keyboard.
- M. The client hook `useRunReview` goes away (no caller left); the server route stays.

## Skills the implementer will apply
| Skill | Files it governs in this plan | Rules to follow | Open |
|---|---|---|---|
| `frontend-ui-architecture` | `client/src/**` | (6) Place code by scope: used by one screen -> its `_components/`; by several screens of a repository -> `client/src/app/repos/[repoId]/_components/`; `page.tsx` only awaits `params` and renders a view. (7) Data only through `lib/hooks/*`, keys only in `query-keys.ts`, visible text only through next-intl. | yes |
| `react-best-practices`, `next-best-practices` | components, pages | (8) Derive during render instead of copying server data into state; a ticking clock is a small leaf component, so the page does not re-render every second. | no |
| `react-testing-library` | `*.test.tsx` | (9) Query by role and name, `fireEvent` and a stubbed `fetch` (no `userEvent`, no MSW), `NextIntlClientProvider` with every namespace the tree reads. | no |
| `security` | everything that shows a finding, an error or a name | (10) Text from agents, PRs and providers is rendered as text or by the existing `Markdown`; links only through `githubBlobUrl` / `githubPrUrl`. | no |

## INSIGHTS applied
From `client/INSIGHTS.md`:
- A button that becomes `disabled` from its own press loses the keyboard focus -> `aria-disabled` plus a check in `onClick`.
- The kit fails WCAG AA -> the quietest text is `--text-secondary`, never `--text-muted`; `--warn` and `--ok` never colour a text; own inputs keep a visible focus.
- The global `MutationCache.onError` toasts every failed mutation -> a mutation that shows its error in place has `meta: INLINE_ERROR_META`; a test of "no toast" renders with the real `Providers`.
- `RunStatus` calls `onDone` again after its streams closed; this hides a race -> left as it is.
- `aria-current` comes from `ShellLink`; `activeKeyFor` already knows `/multi-agent`.
- A page outside a layout wraps itself in `AppShell`; a server `page.tsx` never imports the barrel `@devdigest/ui` (500 at runtime).
- One missing import stops the whole `next dev`, and only the browser shows it -> say in the report which value imports from `@devdigest/shared` are new.

## Global Constraints
- Not touched: `server/**`, `client/src/vendor/**` (exception: one item in `vendor/ui/nav.ts`, Task 12), `contracts/**`, `INSIGHTS.md`, `spec.md`, `ui.md`.
- Contracts come from `@devdigest/shared` (`contracts/observability.ts`: `MultiAgentRunStart`, `MultiAgentRunStarted`, `AgentRunEstimate`, `MultiAgentRun`, `AgentColumn`, `AgentColumnFinding`, `Location`, `MultiAgentRunSummary`, `MULTI_AGENT_MAX`); no hand-written copies.
- Routes: `POST /pulls/:id/multi-agent-run` (202; errors in `ApiError.status`, `.code`, `.details`), `GET /multi-agent-runs/:id`, `GET /repos/:id/multi-agent-runs?pr_id=`, `GET /agents/run-estimates`, `POST /findings/:id/learn`.
- Accessibility on every screen (NFR-6 in `spec.md`): state is carried by a word; every control works from the keyboard with a visible focus; a checkbox sits in a label row at least 24 px high; toggles, tabs and view buttons have a name and expose their state.
- Texts go to `client/messages/en/multiAgent.json`, exactly as quoted in `ui.md`; plurals through ICU.
- Files are changed with Edit and Write. Deleting the files a task names is done with `rm`.
- No commits, pushes or pull requests.

All commands run in `client/`. `R` below stands for `client/src/app/repos/[repoId]`.

## Tasks

### Task 9: Hooks, formats, popover
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices` · **Covers:** AC-3, AC-4 (no toast), AC-29 (polling), NFR-4, NFR-6 (Escape, focus)
**Files:**
- Create: `client/src/lib/hooks/multi-agent.ts` and `multi-agent.test.tsx`; `client/src/lib/format-run.ts` and `format-run.test.ts`; `R/_components/Popover/{Popover.tsx,index.ts,Popover.test.tsx}`; `client/messages/en/multiAgent.json`
- Modify: `client/src/lib/hooks/query-keys.ts`; `client/src/lib/hooks/reviews.ts` (`useFindingAction`); `client/src/lib/providers.tsx` (`QueryCache.onError`); `client/messages/en/runs.json`
**Consumes:** the routes and contracts above.
**Produces:**
- Keys `runEstimates()`, `multiAgentRuns(repoId, prId | null)`, `multiAgentRunsAll()`, `multiAgentRun(id)`, `multiAgentRunAll()`.
- `useRunEstimates()`; `useMultiAgentRuns(repoId, prId?)` (always refetched on mount, every 4 s while a listed run is running); `useMultiAgentRun(id)` (every 2.5 s while `status` is `running`, also after a failed refresh); `useStartMultiAgentRun()` with `{ prId, agentIds }` -> `MultiAgentRunStarted`, `INLINE_ERROR_META`, on success it invalidates `multiAgentRunsAll()`, `prActiveRuns(prId)` and `prRuns(prId)`.
- `useFindingAction(opts?: { goneText?: string })`: with `goneText` a 404 is rethrown as `ApiError` with that text, so the one global toast shows it; on success it also invalidates `multiAgentRunAll()`. Without `opts` nothing else changes.
- A query whose `meta` is `INLINE_ERROR_META` raises no global toast (today only mutations can say so; otherwise a polled page would toast every 2.5 s). `useMultiAgentRun`, `useMultiAgentRuns` and `useRunEstimates` use it.
- `formatRunDuration(ms: number | null)` -> `8.2s`, `2m 05s`, `—`; `formatWholeSeconds(ms)` -> `6s`; `formatRunCost(usd: number | null)` -> `$0.0600`, `$1.25`, `—` (on top of `formatCost`).
- `<Popover label={string} trigger={(p: { ref; onClick; "aria-expanded"; "aria-haspopup" }) => ReactNode} align? width? onOpenChange?>{(close) => ReactNode}</Popover>`: closes on Escape and on a press outside, returns the focus to its trigger, moves the focus inside on open; its height is limited to the window and its content scrolls.

- [x] Write the tests: the formats at 59.95 s, 60 s, 0 and null; polling stops when the run is finished; a rejected start raises no toast with the real `Providers`; a failed poll raises no toast and the next one recovers; Popover: Escape, outside press, focus back, `aria-expanded`.
- [x] Implement. Move the texts of `runs.json` that belong to this feature (`column`, `conflicts`, `tabs`, the old page texts) to `multiAgent.json`, after a search has shown that nobody reads them.
- [x] Run `pnpm exec vitest run src/lib/hooks/multi-agent.test.tsx src/lib/format-run.test.ts "src/app/repos/[repoId]/_components/Popover"` and `pnpm typecheck` -> pass.

### Task 10: Agent selection and the picker on the PR page
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-1, AC-2, AC-3, AC-4, AC-5, AC-8, AC-11, AC-12, AC-72, NFR-6
**Files:**
- Create: `R/_components/AgentSelection/{useAgentSelection.ts,helpers.ts,helpers.test.ts,SelectionTotals.tsx,StartError.tsx,index.ts}`; `R/pulls/[number]/_components/AgentPicker/{AgentPicker.tsx,styles.ts,index.ts,AgentPicker.test.tsx}`
- Modify: `R/pulls/[number]/_components/PrDetailHeader/PrDetailHeader.tsx`, `R/pulls/[number]/_components/PrDetailView/PrDetailView.tsx` (the props `onRunStart`, `onRunsStarted` go away), `client/src/lib/hooks/reviews.ts` (remove `useRunReview`, `RunReviewInput`, and `refreshActiveRuns` when nobody uses it), `client/messages/en/prReview.json` (remove unused `runReview` keys), `client/messages/en/multiAgent.json`
- Delete: `R/pulls/[number]/_components/RunReviewDropdown/`
**Consumes:** `ui.md` section 1 and the table "Start errors" of section 2; hooks, formats and `Popover` of Task 9; `useAgents()` (list order as the server sends it).
**Produces:**
- `helpers.ts`: `defaultSelection(agents)` (enabled, at most the first 8), `selectionTotals(checkedIds, estimates)` -> `{ durationMs: number | null; costUsd: number | null; withoutHistory: number }`, `startErrorOf(error)` -> `{ kind: 'no_diff' | 'in_progress' | 'gone' | 'too_many' | 'other'; runId?: string }` (422 `no_diff`; 409 with `details.id`; 404; 429; the rest).
- `useAgentSelection(initialIds?: string[])` -> agents and estimates with their query states, `checked` (in list order), `toggle`, `clear`, `selectAll`, `reset`, `blocked: 'none' | 'too_many' | null`. The default selection is derived until the user changes something, so agents that load later are checked too. Ids unknown to the agent list are dropped.
- `<SelectionTotals>` and `<StartError repoId error>` (the link "View results" for `in_progress`).
- `<AgentPicker repoId prId hasDiff merged />`.

- [x] Write the tests: helpers with the figures of AC-11, AC-12, AC-72 (9 enabled -> 8), an agent with a duration but no cost; the picker: AC-2 (one request with exactly 2 ids), AC-3 (`router.push` to `/repos/{repoId}/multi-agent/{id}`), AC-4 (422 `no_diff` -> text in place, no toast, same agents checked), AC-5 (0 and 9), AC-8 (no file with a patch -> notice, no request), 409 with the link, estimates failed -> the run is allowed, agents failed -> Retry, no agents -> link to `/agents`, Escape returns the focus.
- [x] Implement. `hasDiff` = some file of the loaded PR has a non-empty `patch`. The menu resets its selection each time it opens. While starting, the checkboxes are locked and a second press sends nothing.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/_components/AgentSelection" "src/app/repos/[repoId]/pulls/[number]/_components/AgentPicker" "src/app/repos/[repoId]/pulls/[number]/_components/PrDetailView"` and `pnpm typecheck` -> pass.

### Task 11: Configure run
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices`, `react-testing-library` · **Covers:** AC-2 - AC-8, AC-11, AC-12, AC-13, AC-72, AC-74 (receiving side), AC-80, NFR-6
**Files:**
- Create: `R/multi-agent/new/page.tsx`; `R/multi-agent/new/_components/{ConfigureRunView,PrSelect,PreviousRuns}/` (component, `index.ts`, styles, tests); `R/multi-agent/_components/run-summary.ts` (texts of one listed run, used by `PreviousRuns` and by Recent runs of Task 15)
- Modify: `client/messages/en/multiAgent.json`
**Consumes:** `ui.md` section 2 and "Configure run" of section 8; Task 9; `useAgentSelection`, `SelectionTotals`, `StartError` of Task 10; `usePulls(repoId)`, `usePullDetail(prId)`, `useMultiAgentRuns(repoId, prId)`.
**Produces:** the address `/repos/{repoId}/multi-agent/new?pr=<number>&agents=<id,id>`; `runSummaryParts(run: MultiAgentRunSummary, t)` -> date, agents, time, cost, or "running", and "+ unknown".

- [x] Write the tests: AC-7 (choose a PR -> `GET /pulls/:id` is sent, Run is inactive with "Loading the pull request…" until it answers), AC-8, AC-13 (two rows newest first, the other PR's run absent, links), AC-2 to AC-4 and AC-11, AC-12 on this screen, AC-74 (`?pr=482&agents=a1,gone` -> that PR and only a1; without `agents` -> the default), no PR chosen -> step 2 muted and Run without a number, unknown repository; `PrSelect`: search by number and title, arrows, Enter, Escape.
- [x] Implement. `PrSelect` is a text field with a list (`role="combobox"`, `listbox`, `option`), newest PR first, "merged" / "closed" as words. Choosing a PR writes it to the address with `router.replace`; the agent selection stays.
- [x] A PR of the address that is not in the list -> nothing is chosen. "Select all" checks the enabled agents, also when they are more than 8: then the limit text of AC-5 shows.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/multi-agent/new"` and `pnpm typecheck` -> pass.

### Task 12: Sidebar item and its entry page
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices` · **Covers:** AC-14, AC-76, AC-77
**Files:**
- Create: `R/multi-agent/page.tsx`, `R/multi-agent/_components/MultiAgentEntry/{MultiAgentEntry.tsx,index.ts,MultiAgentEntry.test.tsx}`
- Modify: `client/src/vendor/ui/nav.ts` (a third group `GLOBAL` with `{ key: "multi-agent", label: "Multi-Agent Review", icon: "Users", href: "/repos/:repoId/multi-agent" }`; nothing else), `client/src/components/app-shell/helpers.test.ts`, `client/messages/en/multiAgent.json`
**Consumes:** `ui.md` section 3, "Opening from the sidebar"; `useMultiAgentRuns(repoId)` of Task 9.
**Produces:** `/repos/{repoId}/multi-agent`, which goes on to `/multi-agent/{id}` of the newest run or to `/multi-agent/new`.

- [x] Write the tests: two runs -> `router.replace` with the newer one, also while it runs; none -> Configure run; `push` is never called (the back button leads to the page before); failed list -> the error with "Retry" and "Start new review", no change of page; unknown repository. In `helpers.test.ts` extend the expected groups with `["GLOBAL", ["multi-agent"]]` and check `isActiveNavHref` for `/repos/r1/multi-agent/new` and `/repos/r1/multi-agent/x`: only this item is current.
- [x] Implement; the decision waits for the request of this visit, not for a cached list.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/multi-agent/_components/MultiAgentEntry" src/components/app-shell` -> pass.

### Task 13: Agent runs tab: link and live logs
**Module:** `client/` · **Skills:** `react-best-practices`, `react-testing-library` · **Covers:** AC-79, AC-82
**Files:**
- Modify: `R/pulls/[number]/_components/RunHistory/RunHistory.tsx` and its test, `R/pulls/[number]/_components/FindingsTab/FindingsTab.tsx`, `R/pulls/[number]/_components/PrDetailView/PrDetailView.tsx`, `R/pulls/[number]/helpers.ts` and `helpers.test.ts`, `R/pulls/[number]/constants.ts` (`MAX_LIVE_LOGS = 4`), `client/messages/en/prReview.json`
- Test: `R/pulls/[number]/_components/FindingsTab/FindingsTab.test.tsx` (new)
**Consumes:** `ui.md` section 9; `RunSummary.multi_agent_run_id`; `usePrActiveRuns` (`run_id`, `ran_at`; its order is not defined, it polls every 4 s).
**Produces:** `shownLiveRuns(active: { run_id: string; ran_at: string | null }[]): string[]`: sorted by `ran_at`, then `run_id`, the first 4.

- [x] Write the tests: a run with a parent has the link to `/repos/{repoId}/multi-agent/{id}`, one without has none, a press on the link does not open the trace; with a counting fake `EventSource`: 6 active -> 4 connections and "Live log of 4 of 6 agents"; one shown run leaves the active list -> the next is connected; the same list in another order -> no new connection; 4 active -> 4 connections, no caption.
- [x] Implement. `RunStatus` gets the ids of `shownLiveRuns`; "Cancel" keeps working on all active runs. `useRunEvents` clears the log and connects its whole list again when that list changes; the stable order makes this happen only when a shown run ends, and the server replays the lines. `useRunEvents` and `RunStatus` are not changed.
- [x] `RunHistory` gets the prop `repoId` for the link; the link stops the propagation of its press and stands under the agent name for every status.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/pulls/[number]/_components/RunHistory" "src/app/repos/[repoId]/pulls/[number]/_components/FindingsTab" "src/app/repos/[repoId]/pulls/[number]/helpers.test.ts"` and `pnpm typecheck` -> pass.

### Task 14: Shared finding card and trace drawer
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-49, AC-51, NFR-6 (chevron)
**Files:**
- Already moved by the main session from `R/pulls/[number]/` to `R/_components/`: `FindingCard/`, `CaseFromFindingDialog/`, `RunTraceDrawer/` (from its `_components/`), `pr-context.tsx`. If they are still in the old place, stop and report.
- Create: `R/_components/finding-format.ts` and `finding-format.test.ts` (`severityColor`, `lineLabel`, `eventsToLog`, `SEV_COLOR`, `SEV_COLOR_FALLBACK` with their tests, taken out of `R/pulls/[number]/helpers.ts`, `constants.ts`, `helpers.test.ts`)
- Modify: imports in the moved folders and in `BlastRadiusCard` (and its test), `DiffTab`, `FindingsPanel`, `PrDetailView`, `RunHistory/RunFindings.tsx`, `RunStatus`; `R/_components/FindingCard/{FindingCard.tsx,styles.ts,FindingCard.test.tsx}`; `client/messages/en/prReview.json`
**Consumes:** `ui.md` section 5 (finding card).
**Produces:** `FindingCard` with a new optional prop `learn?: { learned: boolean; pending: boolean; onLearn: () => void }`; without it the card looks as today. The PR page does not pass it.

- [x] Repair the imports; `pnpm typecheck` lists them. Deep relative paths to `lib/` become `@/lib/...`, also in `vi.mock`; relative paths to `messages/` lose two levels.
- [x] Write the tests: the chevron is a button with a name that holds the finding's title and `aria-expanded`, one press toggles the card once; the header press works as before; `learn` absent -> no Learn button; present -> "Learn", also on an undecided finding; pending -> spinner and no second call; learned -> "Learned", the text "Saved to memory. Reviews do not use memory yet.", no further call; the eval hint and dialog of AC-51 as before.
- [x] Implement. The chevron button needs no handler of its own: its press bubbles to the header, which toggles. "Learned" stays the same button with `aria-disabled`, so the focus is kept. Order: Accept, Dismiss, Learn, Turn into eval case.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]"`, `pnpm typecheck`, `pnpm lint` -> pass (the move touches the whole route, so the whole route is tested once here).

### Task 15: Results page: header, Columns, Recent runs
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-28, AC-29, AC-30, AC-32, AC-44, AC-53 - AC-57 (display), AC-70, AC-71, AC-74, AC-78, AC-80, NFR-5, NFR-6
**Files:**
- Create: `R/multi-agent/[id]/page.tsx`; `R/multi-agent/[id]/_components/{MultiRunView,RunHeader,RecentRuns,ColumnsView}/` (component, `index.ts`, styles, tests); `R/multi-agent/[id]/{helpers.ts,helpers.test.ts,constants.ts}` (agent colours of `ui.md` section 8)
- Modify: `client/messages/en/multiAgent.json`
**Consumes:** `ui.md` sections 3 and 8; `useMultiAgentRun`, `useMultiAgentRuns`, formats, `Popover` (Task 9); `runSummaryParts` (Task 11); `lineLabel`, `severityColor`, `PrContextProvider` in `R/_components/` (Task 14); `usePulls`, `useActiveRepo`, `useRepoNotFound`, `useRefreshPrRuns(prId).refreshAfterRun`, `githubBlobUrl`, `CircularScore`, `Skeleton`, `ErrorState`.
**Produces:**
- `helpers.ts`: `alsoFlaggedBy(run)` -> `Map<findingId, string[]>` (names of the other agents in the finding's group, in column order), `columnNote(column)` -> the text key of its state (section 3, table "Column state"), `agentColor(index)`, `resultsHref(repoId, id, params)`, `newReviewHref(repoId, run)`.
- `MultiRunView` keeps the address state of assumption K and renders `ColumnsView`; Task 16 adds Tabs and the drawer, Task 17 the block below both views.

- [x] Write the tests: running, done, failed, cancelled, timed-out, deleted-review and deleted-agent columns; both phases; the header while running and when finished, with "cost unknown for 1 agent"; AC-30 (a poll brings a failed agent -> its text in the column, no toast with the real `Providers`); a changed status is announced in one `role="status"` region; AC-44; AC-70 (label, same columns); AC-71 (links name `head_sha` of the run); AC-74 (address with the PR number and the existing agents of the run); AC-78 (10 rows, "shown", a press opens another run); not found, not loaded, failed refresh with data, all agent runs deleted; a title `<img src=x onerror=alert(1)>` is shown literally.
- [x] Implement. "PR head changed since this run" = `head_changed` of the answer, or the head of this PR in the PR list differs from `head_sha`. When an agent leaves `running`, call `refreshAfterRun` once, so the PR page is fresh. The page itself opens no live stream.
- [x] An agent without a name (older record, agent deleted) uses the existing fallback `prReview.reviewRun.agentFallback`. `agent_id: null` -> the stored name with "deleted agent". The elapsed time counts from `ran_at` of the run.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/multi-agent"` and `pnpm typecheck` -> pass.

### Task 16: Tabs, actions, trace drawer
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-31, AC-32, AC-45, AC-46, AC-48, AC-49, AC-51, AC-52, AC-71, AC-80, NFR-4, NFR-6
**Files:**
- Create: `R/multi-agent/[id]/_components/TabsView/` (component, `index.ts`, styles, tests)
- Modify: `R/multi-agent/[id]/_components/MultiRunView/` (view switch, drawer), `R/multi-agent/[id]/helpers.ts`, `client/messages/en/multiAgent.json`; `R/_components/RunTraceDrawer/RunTraceDrawer.test.tsx` (AC-52)
**Consumes:** `ui.md` sections 5, 6 and 8; `FindingCard` with `learn` and `RunTraceDrawer` (`runId, agentName, prNumber, findings, ranAt, running, onClose`) in `R/_components/`; `useFindingAction({ goneText })` (Task 9; the action `learn` is `POST /findings/:id/learn`); `alsoFlaggedBy`, `columnNote` (Task 15).
**Produces:** `toFindingRecord(finding: AgentColumnFinding): FindingRecord` in `helpers.ts` (the only cast of `category` and `kind`).

- [x] Write the tests: AC-32 (Tabs, second agent and its trace in the address -> the same state after a new render); AC-31 (running -> live log and Stop run; done, failed, cancelled, timed out -> the stored log with its reason); exactly one `EventSource` with the drawer open on a running agent, none without it; a finding pressed in Columns is open in Tabs; the first card is open without a chosen finding; Accept changes only its finding; Learn -> "Learned", also after a new load; a 404 -> one toast "This finding no longer exists.", the card unchanged; "Also: …" under the card, not inside it; tabs with `aria-selected` and arrow keys.
- [x] Add to the drawer's test AC-52: tokens, cost, "2/3 passed" and the log line with the title and the reason of the dropped finding.
- [x] Implement. The drawer's `running` is the status of the column, so it switches to the stored trace when the run ends. A finding of the address that does not exist (any more) -> the first card is open. `pending` is per finding, so one slow action does not lock the other cards.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/multi-agent" "src/app/repos/[repoId]/_components/RunTraceDrawer"` and `pnpm typecheck` -> pass.

### Task 17: Where agents disagree
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-testing-library` · **Covers:** AC-42, AC-43, AC-71, AC-80, NFR-6
**Files:**
- Create: `R/multi-agent/[id]/_components/Disagreements/` (component, `index.ts`, styles, tests)
- Modify: `R/multi-agent/[id]/_components/MultiRunView/MultiRunView.tsx`, `client/messages/en/multiAgent.json`
**Consumes:** `ui.md` sections 4 and 8; `MultiAgentRun.locations` (`takes` in column order, `groups[].finding_ids`; the server has ordered and titled them) and `columns` (the findings and the reason behind `no_result`: `failed`, `cancelled`, or `done` without findings = "deleted").
**Produces:** `<Disagreements run onOpenFinding={(runId, findingId) => void} />`, below both views.

- [x] Write the tests: AC-43 (2 conflicts and 1 agreement -> 3 rows, 2 with the switch on; the switch has a name and its state); one cell of every kind, "did not flag" without a reason; a group of two is headed "Similar findings · {agents}", every finding keeps its own title, lines, confidence, text and suggested fix; the link of a finding calls `onOpenFinding`; the five states of the table in section 4; the place links to the commit of the run.
- [x] Implement; the switch state is not kept in the address. The rationale and the fix use the existing `Markdown`. The switch is a `button` with `role="switch"`: the kit's `Toggle` has no name.
- [x] Run `pnpm exec vitest run "src/app/repos/[repoId]/multi-agent"`, `pnpm typecheck`, `pnpm lint` -> pass.

## Out of scope
- The Non-goals of the spec: "Stop all", Reply to author, own icons or colours per agent, reasons under "did not flag", the use of learnings in reviews.
- Repairs of the kit, of the drawer (Escape, focus) and of the contrast inside the finding card and the drawer: accepted deviations of NFR-6.
- New e2e flows; the repeated `onDone` of `RunStatus`.

## Risks
- **A press reaches two handlers:** the link in `RunHistory` and the chevron stand inside clickable parents; both have a test.
- **A run ends a moment before its trace is stored:** the drawer can show "No trace available yet." for that moment. Report it if a test or the browser shows it.

## For reviewers
- **Architecture:** code shared by the PR page and the multi-agent pages is in `R/_components/`, not in `src/components/`, because only screens of one repository use it. `vendor/ui/nav.ts` is an exception allowed by the owner.
- **Security:** error texts of providers, agent names and model findings are shown on a new page; the address parameters `pr`, `agents`, `agent`, `finding`, `trace` are only compared with loaded data; `trace` must be a run of the shown multi-agent run.
