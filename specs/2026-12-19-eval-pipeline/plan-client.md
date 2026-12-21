# Eval Pipeline Implementation Plan - part 3: client (Tasks 10-17)

Part of `plan.md` next to this file: its Goal, Assumptions A-P, Decisions, Skills table, INSIGHTS applied, Global
Constraints, Execution and Verification hold here; read them first. Lane B: wave 2 = Tasks 10-14, wave 3 = Tasks 15-17.
All commands run in `client/`; a task's tests run with `pnpm exec vitest run <files>`. `ui.md` sections named under
**Consumes** are binding: every text, state and control listed there is built, texts through `messages/en/eval.json`.

## Rules for every client task
- Contracts come from `@devdigest/shared` (`contracts/eval.ts`, Task 1 of `plan.md`); no hand-written copies of server types.
- Every dialog (Case-from-finding, Case Editor, Run eval, Run all agents / Cancel / Delete / Promote confirmations, Compare) is named (`role="dialog"`, `aria-modal`, `aria-labelledby`), moves focus inside on open, keeps Tab inside, closes on Escape and returns focus to the control that opened it. The vendored `Modal` does none of it: follow `client/src/components/project-context/DocumentPreview/DocumentPreview.tsx:40-70` inside each dialog (no shared dialog component, Decision Rec-5).
- Status, metric direction, expectation marks and selection carry a word or icon besides colour; text colours `--text-secondary` or stronger; busy or blocked buttons use `aria-disabled` plus a check in `onClick` (keeps focus); progress and finished runs are announced in a `role="status"` region without moving focus.
- Numbers: percent as a whole number, deltas in points ("↑4 pt", "▲4 pt"), unknown as "—", never 0.
- Untrusted text (diff, PR title and body, finding titles, prompts, errors) is rendered as plain text.
- Mutations whose error is shown in place carry `meta: INLINE_ERROR_META` (`lib/mutation-errors.ts`).
- Tests render with `NextIntlClientProvider` holding `eval` and every other namespace the tree reads, mock `fetch`, and use `fireEvent`.

## Tasks

### Task 10: Hooks, query keys, shared helpers, text catalogue
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices` · **Covers:** AC-40 (polling), AC-59, AC-93, AC-94 (helpers)
**Files:**
- Create: `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/eval.test.tsx`, `client/src/components/eval/helpers.ts`, `client/src/components/eval/helpers.test.ts`
- Modify: `client/src/lib/hooks/query-keys.ts`, `client/src/lib/hooks/index.ts` (`export * from "./eval"`), `client/messages/en/eval.json` (its unused content is replaced; top-level key `common` now, later tasks add `caseEditor`, `runDialog`, `evalsTab`, `fromFinding`, `dashboard`, `agentDashboard`, `compare`)
**Consumes:** routes of `plan-server.md` Tasks 4, 6, 7, 8 (paths and bodies as in spec.md "Routes").
**Produces:**
- Keys: `evalCases(kind, id)`, `evalCase(id)`, `evalCaseDraft(findingId)`, `evalRuns(kind, id, since)`, `evalRunsAll()` (prefix), `evalRun(id)`, `evalCompare(a, b)`, `evalDashboard()`.
- Hooks: `useEvalCases(owner)`, `useEvalCase(id)`, `useEvalCaseDraft(findingId | null)`, `useCreateEvalCase()`, `useUpdateEvalCase()`, `useAddEvalExpectation()`, `useDeleteEvalCase()`, `useEvalRuns(owner, since?)`, `useEvalRun(id | null)`, `useStartEvalRun(owner)` (agent -> `POST /agents/:id/eval-runs`, skill -> `POST /skills/:id/eval-runs` with `host_agent_id`), `useCancelEvalRun()`, `useRunAllAgents()`, `useEvalCompare(a, b)`, `useEvalDashboard()`, `usePromoteAgentVersion()`. `owner = { kind: "agent" | "skill"; id: string }`.
- Polling (A-H): `useEvalRuns` and `useEvalDashboard` refetch every 2 s while any returned run is `running`; `useEvalRun` while its run is `running`, and when it stops it invalidates the owner's runs, cases and the dashboard. Case mutations invalidate the owner's cases and the dashboard; start / cancel the owner's runs, cases and dashboard; promote the agent queries (`queryKeys.agent`, `agents`).
- `components/eval/helpers.ts`: `formatPct(v)` ("82%" / "—"), `deltaPt(prev, next)` (difference of whole-percent values or null), `latestDoneFull(runs)`, `previousDoneFull(runs)`, `estimateCost({ lastDone, agentModel, cases, trials })` -> `{ kind: "value"; usd } | { kind: "none" } | { kind: "model_changed" }` (AC-93, AC-94: cost per case trial of the last done full run x cases x trials; `none` when no such run or its cost is null), `formatUsd(v)` (two decimals).

- [ ] Write `helpers.test.ts`: AC-59 numbers (0.78 -> 0.82 = "82%", +4), AC-93 ($0.24 over 8 trials, 10 cases, 2 trials -> 0.60), AC-94 (no run / null cost -> `none`; other model -> `model_changed`), null handling.
- [ ] Write `eval.test.tsx`: start posts the right path and body for agent and skill owners; a running run is refetched until it ends, then cases are invalidated (fake timers).
- [ ] Implement; add `common` texts (metric labels "Recall", "Precision", "Citation accuracy", "Cases passed"; statuses passed / failed / error / never run / edited since last run / running / cancelled; "pt"). Run the two tests and `pnpm typecheck` -> pass.

### Task 11: Diff preview with marks and the Case Editor
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-15, AC-16, AC-21, AC-24, AC-25, AC-26, AC-92, NFR-2 (413 text), NFR-6
**Files:**
- Create: `client/src/components/eval/DiffPreview/{DiffPreview.tsx,helpers.ts,DiffPreview.test.tsx}`, `client/src/components/eval/CaseEditor/{CaseEditor.tsx,helpers.ts,CaseEditor.test.tsx}`
- Modify: `client/messages/en/eval.json` (`caseEditor`)
**Consumes:** `ui.md` section 5 and the diff-preview bullets of section 2; Task 10 hooks and helpers.
**Produces:**
- `<DiffPreview diff={string} expectations={EvalExpectationInput[]} />` - own parser in `helpers.ts` (`parseCaseDiff(text)` -> files with lines `{ kind: "add" | "del" | "ctx" | "hunk"; text; newNo? }`, file headers from `+++ b/<path>`), new-side numbers, the word "find" / "no flag" plus a tint on every hunk line (added or context) covered by an expectation of that file; deleted lines are never marked. Read-only, scrolls inside.
- `<CaseEditor owner={{ kind, id, name }} caseId?={string} onClose={() => void} onRun={(caseId: string) => void} runBusy={boolean} />` - the parent decides how a case runs (Task 13).
- `CaseEditor/helpers.ts`: `parseExpectedOutput(text)` -> `{ ok: true; items } | { ok: false; message }` with "Invalid JSON at line {n}" and "Item {i}: {field} {problem}" (Zod `EvalExpectationInput` array, max 50); `FINDING_SKELETON`.

- [ ] Write `DiffPreview.test.tsx`: AC-92 (`must_find` 10-11 and `must_not_flag` 20 -> lines 10, 11 "find", 20 "no flag", nothing else; a mark on a context line; changing the expectation moves the mark).
- [ ] Write `CaseEditor.test.tsx`: AC-16 (New, valid save -> POST body has the owner and no `source_finding_id`); AC-21 (`[{"file": 1}]` -> error at Expected output, Save `aria-disabled`); AC-24 (Run on save on -> `onRun` with the saved id); AC-25 (edit the name -> Run case blocked with "Save the case to run it"); AC-26 (stored result -> "Last run passed · expected 1 finding, got 1 · 1.8s · $0.02"; `stale` -> "Not run since the last edit"; `never_run` -> "Never run"); server errors: `name_taken` under Name with focus there, `invalid_diff` and 413 ("The diff is too large (max 1 MB)") under the Diff tab, `expectation_out_of_diff` with the item index, no toast; Files tab counts; Preview without marks and "Fix the expected output to see its lines." while JSON is invalid; Escape with unsaved changes -> "Discard changes to this case?" (Keep editing / Discard); Escape when clean closes and focus returns to the opener.
- [ ] Implement. Run both tests -> pass.

### Task 12: Run eval dialog and metric cards
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-43, AC-93, AC-94, AC-96 (dialog), AC-59 (card), NFR-6
**Files:**
- Create: `client/src/components/eval/RunEvalDialog/{RunEvalDialog.tsx,RunEvalDialog.test.tsx}`, `client/src/components/eval/MetricCards/{MetricCards.tsx,MetricCards.test.tsx}`
- Modify: `client/messages/en/eval.json` (`runDialog`)
**Consumes:** `ui.md` section 4 (including the single-case variant) and the metric-card bullets of section 3; Task 10.
**Produces:**
- `<RunEvalDialog owner={{ kind, id, name }} variant="full" | "single_case" caseId?={string} caseName?={string} onStarted={(run: EvalRun) => void} onClose={() => void} />` - reads cases count and dataset version (`useEvalCases`), agents (`useAgents`: the owner agent's provider, model and strategy; for a skill the host list and the host's model), last runs (`useEvalRuns`, for the estimate). Full: trials 1 / 2 / 3 (radio group), call line counts cases x trials ("at least" when the strategy is `map-reduce`), estimate per `estimateCost`. Skill: "Host agent" select; no agent -> "Create an agent to run skill evals" and Run blocked. Single-case variant (AC-96): title "Run case · {case name}", host select, no trials, 1 call. Start errors (`no_cases`, `too_many_cases`, `llm_key_missing` + link "Add a key in Settings" to `/settings/api-keys`, `eval_run_in_progress`) as text above the buttons, no toast; Run busy while pending; 202 -> `onStarted`, close.
- `<MetricCards latest={EvalRun | null} previous={EvalRun | null} spark?={EvalRun[]} />` - Recall, Precision, Citation accuracy (grounding pass rate), Cases passed `cases_passed / cases_total`; delta with arrow and "pt" only when `previous` exists; optional `Sparkline` (`@devdigest/ui`) per metric.

- [ ] Write `RunEvalDialog.test.tsx`: AC-93 text "Estimated cost ≈ $0.60" (and it changes with trials); AC-94 both texts; AC-43 (8 cases -> "Run eval (8)", call line, "at least" for map-reduce); AC-96 variant (host select, no trials, request names the chosen host, `trials: 1`, `case_id`); `llm_key_missing` text with link and no toast; Escape closes and returns focus.
- [ ] Write `MetricCards.test.tsx`: 0.78 -> 0.82 shows "82%" and "↑4 pt"; no previous -> no delta; null -> "—".
- [ ] Implement. Run both tests -> pass.

### Task 13: Evals panel and the Evals tabs of agent and skill
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-58, AC-59, AC-60, AC-74, AC-95, AC-96 (trigger), AC-85 (Cancel run UI), AC-87 (cancelled line), NFR-6, NFR-8
**Files:**
- Create: `client/src/components/eval/EvalsPanel/{EvalsPanel.tsx,helpers.ts,EvalsPanel.test.tsx}`
- Modify: `client/src/app/agents/constants.ts` (`AGENT_TABS` + `"evals"`), `client/src/app/agents/helpers.test.ts` (line 8: `evals` stays `evals`), `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` (`TABS` + `{ key: "evals", labelKey: "editor.tabs.evals", icon: "FlaskConical" }`, key exists in `messages/en/agents.json`), `.../AgentEditor/AgentEditor.tsx` (render `EvalsPanel` for `evals`), `.../AgentEditor/AgentEditor.test.tsx`, `client/src/app/skills/_components/SkillDetail/_components/EvalsTab/EvalsTab.tsx` (placeholder -> `EvalsPanel` of the skill), `client/src/app/skills/_components/SkillDetail/SkillDetail.test.tsx`, `client/messages/en/eval.json` (`evalsTab`)
**Consumes:** `ui.md` sections 3 and 9; Tasks 10-12.
**Produces:** `<EvalsPanel owner={{ kind, id, name, version? }} headerAction?={ReactNode} />` - the agent passes the link "View full dashboard →" to `/eval/<agentId>` as `headerAction`; the skill passes none.

Behaviour (texts and states from the sections): cards = `MetricCards` of `latestDoneFull` / `previousDoneFull` of the owner's runs; summary line (dataset, agent version, model, trials, cost, start, invalid citations, unlabelled; for a skill prefixed "skill v{n} · host {name} v{m}"); while a full run is `running`: "Running · {done}/{total} case trials [Cancel run]" with the confirmation of section 3 and Run all evals busy; latest full run `cancelled` / `failed` -> their line above the cards; case rows (status icon + text alternative, name, sub-line, tag, icon buttons "Run {name}", "Edit {name}", "Delete {name}"); Delete confirmation; Edit / New open `CaseEditor`; Run all evals opens `RunEvalDialog` (full). Row Run, Run case and Run on save run one case: agent -> `useStartEvalRun` with `{ case_id }`; skill -> host of the skill's latest full run if that agent is still in `useAgents` (AC-95), else `RunEvalDialog` variant `single_case` (AC-96); the row shows "Running…" until `useEvalRun` reports it ended. No agent in the workspace (skill) -> runs blocked with "Create an agent to run skill evals" (EC-32). Loading, empty ("No eval cases yet…" + New eval case), no-run and error states.

- [ ] Write `EvalsPanel.test.tsx`: AC-59 card values; AC-60 (a `stale` case row reads "edited since last run"); AC-95 (skill whose latest full run used host A -> Run on a row posts host A, `trials: 1`, no dialog); AC-96 (no runs, and host deleted -> dialog with host select); running line and Cancel run confirmation -> cancel request; cancelled and failed lines; Delete confirmation text; empty state; EC-32.
- [ ] Update `helpers.test.ts`, `AgentEditor.test.tsx` (Evals tab is listed and renders the panel), `SkillDetail.test.tsx` (Run on evals still opens the tab, which now shows the panel).
- [ ] Implement. Run the four test files -> pass.

### Task 14: FindingCard action and the Case-from-finding dialog
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-1 - AC-5, AC-11 / AC-12 (client side), AC-92 (dialog), NFR-6
**Files:**
- Create: `client/src/app/repos/[repoId]/pulls/[number]/_components/CaseFromFindingDialog/{CaseFromFindingDialog.tsx,helpers.ts,CaseFromFindingDialog.test.tsx}`
- Modify: `.../_components/FindingCard/FindingCard.tsx` (action after Dismiss at the accept/dismiss row near line 101), `.../FindingCard/FindingCard.test.tsx`, `client/src/lib/toast.tsx` (optional `action?: { label: string; href: string }` rendered as a link in the toast; existing calls unchanged), `client/messages/en/eval.json` (`fromFinding`)
**Consumes:** `ui.md` sections 1 and 2; `useEvalCaseDraft`, `useCreateEvalCase`, `useAddEvalExpectation`, `DiffPreview` (Tasks 10, 11).
**Produces:** nothing for other tasks.

- FindingCard: secondary button with `FlaskConical` and the text "Turn into eval case"; pending finding -> `aria-disabled` and the hint "Accept or dismiss the finding first" tied by `aria-describedby`, shown on hover and focus; otherwise opens the dialog.
- Dialog: title "Turn finding into eval case · {agent name}"; loading skeleton with "Preparing the case…"; `no_diff` and `agent_missing` texts of section 2 with Save blocked; target "New case" (name = `kebabName(title)` cut at 60, in `helpers.ts`) or "Add to existing case" (only when `existing_cases` is not empty; hides the name, shows "The case keeps its own diff from {date}", previews that case's diff and its stored expectations); kind preset from the decision with its help line; start / end line editable, the rest read-only; marks move when lines change. Save new -> `POST /eval-cases` with owner = draft agent, `pr_meta` from the draft, `source_finding_id`; existing -> `POST /eval-cases/:id/expectations`. Field errors (`name_taken`, `expectation_out_of_diff`, `conflicting_expectations`, `duplicate_expectation`, name length) under their field with focus there, no toast. Success -> close, toast "Saved to eval case {name}" with the link "Open case" to `/agents/<agentId>?tab=evals`. Cancel, Escape and close store nothing.

- [ ] Write `FindingCard.test.tsx` cases: AC-2 (pending -> blocked + hint), accepted and dismissed -> enabled, click opens the dialog.
- [ ] Write `CaseFromFindingDialog.test.tsx`: AC-3 (`must_find` with file, lines, severity, category, title), AC-4 (`must_not_flag`), AC-5 states (`no_diff`, `agent_missing`, the existing-case option only with cases), save new and save to existing send the right requests, `name_taken` under Name with focus, Escape sends nothing and returns focus to the button, AC-92 marks in the preview.
- [ ] Implement. Run both test files -> pass.

### Task 15: Eval Dashboard `/eval` and the sidebar item
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices`, `react-testing-library` · **Covers:** AC-61, AC-62 (client), AC-63 (client), NFR-6
**Files:**
- Modify: `client/src/vendor/ui/nav.ts` (one line in SKILLS LAB after Conventions: `{ key: "eval", label: "Eval Dashboard", icon: "FlaskConical", href: "/eval" }`; nothing else in `vendor/ui`), `client/eslint.config.mjs` (`ROUTES` + `'eval'`)
- Create: `client/src/app/eval/page.tsx` (thin, like `app/agents/[id]/page.tsx`), `client/src/app/eval/_components/EvalDashboardView/{EvalDashboardView.tsx,EvalDashboardView.test.tsx}`, `client/src/app/eval/_components/RunStatusCell/RunStatusCell.tsx` (running "Running {done}/{total}", failed with error tooltip, cancelled; reused by Task 16)
- Modify: `client/messages/en/eval.json` (`dashboard`)
**Consumes:** `ui.md` section 6; `useEvalDashboard`, `useRunAllAgents` (Task 10).
**Produces:** route `/eval`; `RunStatusCell` for `app/eval/[agentId]`.

- Agent cards (whole card links to `/eval/<agentId>`, disabled tag, sparkline of `spark`, values of `last_run`, "No eval cases · Add cases in the agent's Evals tab" linking to `/agents/<id>?tab=evals`, "No runs yet"); recent runs table (bars with the percentage as text, `RunStatusCell`, row links); Run all agents confirmation with the counts and the skip sentence of section 6, then toast "Started {n} runs, skipped {m}" and "Skipped: …" on cards for all five reasons until reload; loading, no agents ("No agents yet" + "Create agent" to `/agents`), no runs, error states. The sidebar item is active on `/eval*` through the existing `activeKeyFor`.

- [ ] Write `EvalDashboardView.test.tsx`: card states (no cases, no runs, disabled), running / failed / cancelled rows, Run all agents: confirmation text, request, toast and the five skip labels.
- [ ] Implement. Run the test and `pnpm lint` -> pass (the new route is inside `ROUTES`).

### Task 16: Per-agent dashboard `/eval/[agentId]`
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `next-best-practices`, `react-best-practices`, `react-testing-library` · **Covers:** AC-64 - AC-66, AC-68, AC-85 (row cancel), AC-87 (trend excludes cancelled), NFR-6
**Files:**
- Create: `client/src/app/eval/[agentId]/page.tsx`, `client/src/app/eval/[agentId]/helpers.ts` + `helpers.test.ts`, `client/src/app/eval/[agentId]/_components/AgentEvalView/{AgentEvalView.tsx,AgentEvalView.test.tsx}`, `.../_components/MetricTrend/{MetricTrend.tsx,MetricTrend.test.tsx}`, `.../_components/RecentRunsTable/{RecentRunsTable.tsx,RecentRunsTable.test.tsx}`
- Modify: `client/messages/en/eval.json` (`agentDashboard`)
**Consumes:** `ui.md` section 7; `MetricCards`, `RunEvalDialog` (Task 12), `RunStatusCell` (Task 15), Task 10 hooks.
**Produces:** route `/eval/<agentId>?period=7d|30d|90d|all` (default `30d`); `onCompare(older, newer)` hook-up point for Task 17 inside `AgentEvalView`.

- `helpers.ts`: `periodSince(period, now)`; `datasetBoundaries(points)` (AC-65: one boundary per change, label of the later point); `dipBanner(latest, previous)` (AC-66: only same dataset version, rounded values, "{Metric} dipped {x}pts on v{N}" for each drop then "{Metrics} up." for rises, e.g. "Precision dipped 2pts on v7. Recall and citation up."); `canCompare(selected)` (exactly two `done` runs).
- View: breadcrumb, "← All agents", agent selector and period selector that rewrite the URL, Run eval -> `RunEvalDialog`, subtitle "Regression harness · {n} runs on the {c}-case set (dataset v{d})", banner (warning icon, `--text-primary`), cards with sparklines of the last 10 done full runs, trend, recent runs table; "Agent not found" with a link to `/eval`; "No runs in the last {period}." + "Show all time"; "No runs yet."; error state.
- `MetricTrend`: recharts `LineChart` (recharts is a client dependency) with one point per `done` full run in the period, three lines told apart by colour, marker shape and legend, dashed `ReferenceLine` "dataset v{n}" at each boundary; each point is focusable and shows the tooltip (time, model, agent version, dataset version, cost, trials, recall, precision, citation) on hover and focus, Escape hides it.
- `RecentRunsTable`: columns of section 7, 24 x 24 px checkboxes only for `done` rows, running rows with "Cancel run" and the section 3 confirmation; Compare enabled only by `canCompare`, otherwise its hint "Select two runs to compare".

- [ ] Write `helpers.test.ts` (AC-65: 3, 3, 5 -> one boundary "dataset v5"; AC-66: both examples of the spec; `canCompare`), `RecentRunsTable.test.tsx` (AC-68: 1, 2, 3 selected; non-done rows not selectable; cancel confirmation sends the request), `MetricTrend.test.tsx` (boundary label rendered; focusing a point shows its tooltip text), `AgentEvalView.test.tsx` (period change rewrites the URL; unknown agent text; empty-period state).
- [ ] Implement. Run the four tests -> pass.

### Task 17: Compare modal and Promote
**Module:** `client/` · **Skills:** `frontend-ui-architecture`, `react-best-practices`, `react-testing-library` · **Covers:** AC-69 - AC-71, AC-72 / AC-73 (client), AC-90, AC-91 (client), NFR-6
**Files:**
- Create: `client/src/app/eval/[agentId]/_components/CompareModal/{CompareModal.tsx,line-diff.ts,CompareModal.test.tsx}` (`line-diff.ts` = a copy of `client/src/app/skills/_components/SkillDetail/_components/VersionDiffModal/line-diff.ts`, which may not be imported across routes; Decision Rec-4)
- Modify: `.../_components/AgentEvalView/AgentEvalView.tsx` (Compare opens the modal), `client/messages/en/eval.json` (`compare`)
**Consumes:** `ui.md` section 8; `useEvalCompare`, `usePromoteAgentVersion`, `useAgent` (current version) from the hooks.
**Produces:** nothing for other tasks.

- Title "Compare runs · v{old} → v{new}", subtitle with the newer run's case count; dataset warning of AC-70 and "On {k} shared cases: {old} → {new}" / "No shared cases" under each card only when dataset versions differ; cards older → newer with ▲ / ▼ and points or "no change", "—" without delta; line with model, trials, invalid citations, pass; "Cases that changed ({n})" or "No case changed its result.", hidden when there is no shared case; prompt diff with `+` / `-` prefixes, `<ins>` / `<del>`, scrolling, or "System prompt unchanged". Promote v{N} (N = newer run's agent version) blocked with "v{N} is the current version" when current; confirmation "Make v{N}'s configuration the current one? Skills stay as they are now."; success -> close, toast "{agent} is now v{M}, with v{N}'s configuration"; 404 -> "Version v{N} is no longer stored." in the modal, no toast; compare failure -> `ErrorState` with Retry in the body.

- [ ] Write `CompareModal.test.tsx`: AC-70 (datasets 3 and 5 -> warning with both numbers), AC-71 (one added line -> one `ins`; equal prompts -> the text), AC-90 (7 shared -> lines on every card; 0 -> "No shared cases"), AC-91 list rows, EC-31 (current version -> Promote blocked with the text), promote success toast and 404 text, Escape returns focus to Compare.
- [ ] Implement. Run the test, then `pnpm lint`, `pnpm typecheck` and `pnpm test` -> pass.
