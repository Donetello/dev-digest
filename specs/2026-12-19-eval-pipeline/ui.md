# UI: Eval Pipeline (SPEC-04)

Source: owner-supplied mockups, described in text by the main session on 2026-12-19 (the spec author did not see the
images): FindingCard, Eval Dashboard, per-agent dashboard, Compare modal, Agents page Evals tab, Eval case modal, Skills
page Evals tab. Behaviour is in [spec.md](spec.md). Texts are English and go through `client/messages/en/`. `eval.json`
already holds part of them, unused today. Numbers follow the product rules: a percentage is shown as a whole number,
deltas in points, an unknown value as "—", never 0. Accessibility numbers are in NFR-6.

## 1. FindingCard action (PR page -> Review runs -> expanded finding)
```
[✓ Accept] [✕ Dismiss] [⚗ Turn into eval case]
```
- `Turn into eval case` is a secondary button with a flask icon and visible text, placed after Dismiss in the existing
  action row.
- Accepted or dismissed finding: enabled. Click opens the Case-from-finding dialog (section 2).
- Pending finding: disabled, with the hint "Accept or dismiss the finding first", readable by keyboard focus as well as
  by hover.
- The mockup also draws `Learn` and `Reply to author`: not added (spec.md, Non-goals).

## 2. Case-from-finding dialog (modal)
```
Turn finding into eval case · Security Reviewer
Source: acme/web#12 · "Hardcoded Stripe key"                         [source PR link]
Target:  (•) New case  [ name: hardcoded-stripe-key        ]
         ( ) Add to existing case  [ select: stripe-key-leak ▾ ]
Expectation
  Kind   [must_find ▾]    File  src/config.ts    Lines [12] – [12]
  Severity CRITICAL · Category security · Title "Hardcoded Stripe key"
Diff (read-only, scrolls)  ▸ src/config.ts  ▸ src/pay.ts
   11    const config = {
   12  + stripeKey: "sk_live_…"                                  find
                                                     [Cancel] [Save case]
```
- Title: "Turn finding into eval case · {agent name}".
- Name is prefilled with the finding's title in kebab-case, cut at 60 characters; the user may change it (1-80
  characters).
- Kind is preset from the decision: accepted -> `must_find`, dismissed -> `must_not_flag`; the user may change it.
  Under a `must_not_flag` kind the line "The agent must not flag these lines." is shown; under `must_find` the line
  "The agent must report a finding on these lines."
- Name, kind, start and end line are editable; file, severity, category and title are shown and kept as copied.
- "Add to existing case" is shown only when the agent has cases from the same PR. Picking it hides the name field and
  shows "The case keeps its own diff from {date}"; the preview then shows that case's diff.
- The diff preview is read-only, plain text, with file headers and new-side line numbers; long diffs scroll inside the
  dialog. Every hunk line (added or context, spec.md "hunk lines") inside an expectation's range - the new one and, for
  an existing case, its stored ones - carries the word "find" or "no flag" at its right edge, plus a background tint
  (AC-92). Changing the lines moves the marks at
  once.
- States:
  - loading: a skeleton in the dialog body with the status text "Preparing the case…"; Save disabled;
  - `no_diff`: "This PR has no stored diff. Open the PR page once so DevDigest loads its files, then try again." Save
    disabled;
  - `agent_missing`: "The agent that produced this finding was deleted. Create the case by hand from the agent's Evals
    tab." Save disabled;
  - saving: Save shows its spinner; the dialog stays open;
  - field errors (`name_taken`, `expectation_out_of_diff`, `conflicting_expectations`, `duplicate_expectation`, a name
    that is empty or too long): the message under the field it concerns, focus moves there, no toast;
  - success: the dialog closes; a toast "Saved to eval case {name}" with a link "Open case" to the agent's Evals tab.
- Cancel, Escape and the close button store nothing.

## 3. Agent editor -> Evals tab (`/agents/<id>?tab=evals`)
```
Config · Skills · Context · Evals
EVAL METRICS                                        View full dashboard →
[Recall 82% ↑4 pt] [Precision 91% ↓2 pt] [Citation accuracy 95% ↑1 pt] [Cases passed 17/20]
dataset v7 · agent v7 · gpt-4.1 · 3 trials · $0.23 · 2026-05-29 09:14 · 2 invalid citations · 4 unlabelled
Eval cases  3 / 5 passing                      [Run all evals] [+ New eval case]
 ✓ stripe-key-leak            expected 1 finding, got 1        CRITICAL · security   [▷] [✎] [🗑]
 ✕ ssrf-webhook               expected 1 finding, got 0        WARNING · bug         [▷] [✎] [🗑]
 ○ missing-retry-after        never run                                             [▷] [✎] [🗑]
 ✓ clean-refactor-no-flags    expected 0 findings, got 0       empty []             [▷] [✎] [🗑]
 ◐ service-role-in-client     edited since last run           CRITICAL · security   [▷] [✎] [🗑]
```
- Only the Evals tab is added to the existing tabs; the mockup's Stats and CI tabs are not (spec.md, Non-goals).
- Metric cards: value of the latest `done` full run; delta to the previous `done` full run with an arrow and the word
  "pt"; no previous run -> no delta. "Citation accuracy" is the product label of grounding pass rate. "Cases passed"
  shows `cases_passed / cases_total` of that run.
- The line under the cards names dataset version, agent version, model, trial count, cost, start time, invalid
  citations and unlabelled findings of that run.
- While a full run is running: the cards keep the last values; the line "Running · {done}/{total} case trials
  [Cancel run]" replaces the summary line; Run all evals is busy. Cancel run asks "Cancel this run? Finished case trials
  are kept, the run gets no metrics." with Keep running / Cancel run.
- Latest full run `cancelled`: a line "Last run cancelled at {done}/{total} case trials" above the cards; the cards show
  the last `done` run.
- Case rows: status icon with a text alternative (passed / failed / error / never run / edited since last run), name,
  sub-line from the case's last result, tag = severity and category of the first expectation, or "empty []" when the
  case has none. Row actions are icon buttons with names "Run {name}", "Edit {name}", "Delete {name}".
- Run (row) starts a single-case run at once (for a skill case, see section 9); the row shows "Running…" until it
  ends. Edit opens the Case Editor (section 5).
  Delete asks "Delete eval case {name}? Past runs keep their copy." with Cancel / Delete.
- "Run all evals" opens the Run eval dialog (section 4). "+ New eval case" opens an empty Case Editor.
- States: loading - skeleton of cards and five rows; no cases - EmptyState "No eval cases yet. Create one to assert
  this agent's expected findings on a sample diff." with the button "New eval case"; cases but no full run - cards show
  "—" and "No runs yet"; latest run `failed` - a line "Last run failed: {error}" above the cards, the cards show the
  last `done` run; load error - ErrorState with Retry in place of the tab body.

## 4. Run eval dialog (from Run all evals, Run eval, and Skills Run)
```
Run eval · Security Reviewer
8 cases · dataset v7 · agent v7 · gpt-4.1
Trials per case  (•) 1  ( ) 2  ( ) 3
This makes 8 review calls to openai.
Estimated cost ≈ $0.24 (from the last run's cost per case trial)
                                                   [Cancel] [Run eval (8)]
```
- The review-call line counts cases x trials and changes with the trial choice; with a map-reduce strategy it adds "at
  least" before the number.
- The estimate line (AC-93) is the last `done` full run's cost divided by its case trials, times cases x trials, shown
  with "≈" and two decimals; it changes with the trial choice. Without a basis it reads "No estimate yet" or "No
  estimate: model changed since the last run" (AC-94).
- For a skill run the dialog adds "Host agent [select]" (agents of the workspace); the estimate then uses the skill's
  last `done` run. With no agent it shows "Create an agent to run skill evals" and Run disabled.
- Single-case variant, only for a skill case with no usable host (AC-96): title "Run case · {case name}", the line
  "1 case · dataset v{d}", the host selector, no trials choice (always 1), the review-call line "This makes 1 review
  call to {provider}." and the estimate line; the button reads "Run case" (amendment 2).
- Errors from the start request (`no_cases`, `too_many_cases`, `llm_key_missing`, `eval_run_in_progress`) are shown as
  text in the dialog above the buttons, without a toast; `llm_key_missing` adds the link "Add a key in Settings".
- Run is busy while the request is pending; on 202 the dialog closes and the page shows the running state.

## 5. Case Editor (modal: "Eval case · {name}" or "New eval case")
```
Eval case · stripe-key-leak
Security Reviewer · simulate a PR and assert the expected output
Name* [stripe-key-leak                    ]
Input   Diff · Files · PR meta                         [Edit | Preview]
  ┌ unified diff, monospace ──────────────────────────────────┐
Expected output            [valid JSON]        [+ Finding skeleton]
  ┌ JSON editor ──────────────────────────────────────────────┐
  │ [{ "kind": "must_find", "file": "src/config.ts",          │
  │    "start_line": 12, "end_line": 12,                      │
  │    "severity": "CRITICAL", "category": "security",        │
  │    "title": "Hardcoded Stripe key" }]                     │
Last run passed · expected 1 finding, got 1 · 1.8s · $0.02
Source: finding in acme/web#12 (or "manual", or "source deleted")
[Run on save ◯]                         [Cancel] [Run case] [Save]
```
- Diff tab, Edit view: editable monospace text area. For a case made from a finding it is editable too; an edit is a
  change of the case (dataset version plus 1).
- Diff tab, Preview view (existing `caseEditor.preview` text): the same diff read-only with new-side line numbers and
  the "find" / "no flag" marks of every valid expectation in the Expected output, as in section 2 (AC-92). While the
  Expected output is invalid JSON the preview shows the diff without marks and the line "Fix the expected output to
  see its lines."
- Files tab: read-only list of the files in the diff with their added and removed line counts.
- PR meta tab: Title and Body fields (existing `caseEditor.titleLabel` / `bodyLabel`).
- Expected output: JSON editor with a badge "valid JSON" / "invalid JSON" (a word, not only colour). "+ Finding
  skeleton" appends `{ "kind": "must_find", "file": "", "start_line": 1, "end_line": 1 }`. The mockup's skeleton has no
  `kind` and no `end_line`: both are needed by the contract.
- Field errors: JSON syntax error -> "Invalid JSON at line {n}"; shape error -> "Item {i}: {field} {problem}"; server
  errors (`invalid_diff` under the Diff tab, `expectation_out_of_diff` and `conflicting_expectations` under Expected
  output with the item index, `name_taken` and a name that is empty or over 80 characters under Name, 413 -> "The diff
  is too large (max 1 MB)" under the Diff tab). Focus moves to the first field in error, no toast.
- Last run panel: from the case's last result: "Last run passed" / "Last run failed" / "Last run errored: {error}",
  then "expected {n} finding(s), got {m} · {duration}s · ${cost}" ("—" for an unknown cost); "Not run since the last
  edit" when stale; "Never run" when there is no result.
- Run case: disabled with the hint "Save the case to run it" while there are unsaved changes; busy while its run is
  running; the Last run panel updates when it ends. For a skill case, Run case and Run on save pick the host agent as
  section 9 says.
- Run on save: a labelled switch "Run on save", off by default.
- Leaving with unsaved changes (Cancel, Escape, close) asks "Discard changes to this case?" with Keep editing / Discard.

## 6. Eval Dashboard (`/eval`) and the sidebar item
```
Sidebar · SKILLS LAB: Skills · Agents · Conventions · Eval Dashboard
Eval Dashboard
Regression harness across all reviewer agents · pick an agent to see its runs      [▷ Run all agents]
AGENTS
┌ Security Reviewer  [gpt-4.1]                                  ┐
│ Last run v7 · 2026-05-29 09:14 · 17/20 pass   ~sparkline~     │
│ RECALL 82%   PREC 91%   CITE 95%                           ›  │
└───────────────────────────────────────────────────────────────┘
RECENT EVAL RUNS · ALL AGENTS
Agent | Ran at | Version | Recall | Precision | Citation | Pass
Security Reviewer | 2026-05-29 09:14 | v7 | ███ 82% | ███ 91% | ███ 95% | 17/20
```
- Sidebar: item "Eval Dashboard" (existing `shell.json` `nav.eval`) with a flask icon in the SKILLS LAB group, after
  Conventions, linking to `/eval`; active on every `/eval*` path (existing `activeKeyFor`). Constraint decided by the
  owner (2026-12-19): the item is added by a one-line change of the vendored `client/src/vendor/ui/nav.ts`, as for
  SPEC-01 and SPEC-02.
- Agent cards: one per agent of the workspace, disabled agents with a "disabled" tag. Sparkline = recall, precision
  and citation of the last 10 `done` full runs. Values are the latest `done` full run. An agent with no cases: "No eval
  cases · Add cases in the agent's Evals tab" linking there. An agent with cases and no run: "No runs yet". The whole
  card links to `/eval/<agentId>`; the chevron is decoration.
- Recent runs table: latest 20 full runs of all agents; bars carry the percentage as text; a running run shows
  "Running {done}/{total}" in the Pass column; a failed run shows "failed" with the error as its tooltip and "—" in the
  metric columns; a cancelled run shows "cancelled" and "—" in the metric columns. A row links to that agent's
  dashboard.
- Run all agents opens a confirmation: "Run all agents? {a} agents · {c} cases · {c} review calls with 1 trial. Agents
  that are disabled, have no cases, have more than 50 cases, have no API key or are already running are skipped." with
  Cancel / Run. After the answer a toast says "Started {n} runs, skipped {m}", and each skipped agent's card shows
  "Skipped: disabled" / "Skipped: no cases" / "Skipped: too many cases" / "Skipped: no API key" / "Skipped: already
  running" until the page is reloaded (amendment 1).
- States: loading - skeleton cards and table rows; no agents - EmptyState "No agents yet" with "Create agent" linking
  to `/agents`; no runs at all - the table shows "No runs yet. Create an eval case and run it."; load error - ErrorState
  with Retry.

## 7. Per-agent dashboard (`/eval/<agentId>?period=30d`)
```
Skills Lab › Eval Dashboard › Security Reviewer
← All agents
Security Reviewer [gpt-4.1]                   [agent ▾]  [30 days ▾]  [▷ Run eval]
Regression harness · 5 runs on the 20-case set (dataset v7)
⚠ Precision dipped 2pts on v7. Recall and citation up.
[Recall 82% ↑4 pt ~spark~] [Precision 91% ↓2 pt ~spark~] [Citation accuracy 95% ↑1 pt ~spark~]
METRIC TREND   (recall / precision / citation lines, x = run start)   ┊ dataset v7
RECENT RUNS                                                         [Compare]
☐ | Ran at | Version | Dataset | Model | Trials | Recall | Precision | Citation | Invalid cit. | Pass | Cost
```
- The URL keeps the agent and the period; reload keeps both; the agent selector and the period change the URL.
  Period choices: 7 days, 30 days, 90 days, all time; default 30 days.
- Subtitle: "Regression harness · {n} runs on the {c}-case set (dataset v{d})", where n counts full runs in the period
  and c, d are the agent's current case count and dataset version. The mockup's word "trace" is replaced by "case".
- Banner (AC-66): warning icon and text in `--text-primary`; "{Metric} dipped {x}pts on v{N}" for each drop, then
  "{Metrics} up." for the rises, for example "Precision dipped 2pts on v7. Recall and citation up." No banner when
  the last two `done` runs used different dataset versions.
- Metric cards: as section 3, with deltas in points (the mockup's "↑0.04" is written "↑4 pt") and a sparkline of the
  last 10 `done` full runs.
- Metric trend: one point per `done` full run in the period; three lines told apart by colour and by marker shape and
  legend. A dashed vertical boundary with the label "dataset v{n}" where the dataset version changes (AC-65). Tooltip
  on hover and on keyboard focus of a point: run time, model, agent version, dataset version, cost, trial count,
  recall, precision, citation.
- Recent runs table: full runs in the period, newest first, with checkboxes (24 x 24 px target); columns as sketched;
  Version = agent version "v{n}"; Cost "—" when unknown. Running, failed and cancelled rows show as in section 6 and
  cannot be selected; a running row has a "Cancel run" button with the confirmation of section 3. Compare is enabled
  with exactly two selected rows (AC-68), and shows "Select two runs to compare" as its hint otherwise.
- Run eval opens the Run eval dialog (section 4).
- States: loading - skeletons; unknown agent id - "Agent not found" with a link to `/eval`; no runs in the period -
  "No runs in the last {period}." with a button "Show all time"; no runs at all - "No runs yet."; load error -
  ErrorState with Retry.

## 8. Compare modal
```
Compare runs · v6 → v7
Old prompt vs new — metric deltas and prompt diff on the 20-case set
⚠ These runs used different case sets (dataset v5 vs v7). Deltas may not be comparable.
[Recall 78% → 82% ▲4 pt] [Precision 93% → 91% ▼2 pt] [Citation 94% → 95% ▲1 pt] [Cost $0.21 → $0.23]
 On 17 shared cases: 79% → 83%   On 17 shared cases: 94% → 92%   On 17 shared cases: 94% → 95%
Model gpt-4.1 → gpt-4.1 · Trials 3 → 3 · Invalid citations 3 → 2 · Pass 16/20 → 17/20
CASES THAT CHANGED (2)
 ✕ ssrf-webhook            passed → failed
 ✓ missing-retry-after     failed → passed
SYSTEM PROMPT DIFF        ■ v6 (old)  ■ v7 (new)
  unchanged line
+ added line
- removed line
                                                          [Close] [Promote v7]
```
- Older run on the left of every arrow, by start time. Deltas in points with ▲ / ▼ and the sign; equal values show
  "no change". An unknown value on either side shows "—" and no delta.
- The subtitle's case count is the newer run's. The dataset warning (AC-70) and the "On {k} shared cases" line under
  each metric card (AC-90) appear only when dataset versions differ; with no shared case the line reads "No shared
  cases".
- Cases that changed (AC-91): heading "Cases that changed ({n})", one row per shared case whose result differs, with a
  status icon and the text "{old} → {new}" (passed / failed / error). None: "No case changed its result." When there
  are no shared cases the block is not shown.
- Prompt diff: line-level, plain text, `+` and `-` prefixes as well as background colour; "System prompt unchanged" when
  equal (AC-71). Long prompts scroll inside the modal.
- Promote: label "Promote v{N}" with N = the newer run's agent version; disabled with "v{N} is the current version"
  when it is current. Click asks "Make v{N}'s configuration the current one? Skills stay as they are now." with Cancel /
  Promote; on success the modal closes and a toast says "Security Reviewer is now v{M}, with v{N}'s configuration".
- Promote failure (404): text in the modal "Version v{N} is no longer stored." and no toast.
- Compare request failure (`not_comparable`, 404): ErrorState in the modal body with Retry.

## 9. Skills page -> Evals tab (`/skills/<id>?tab=evals`)
- Replaces the empty state of `specs/skills/spec.md` FR-15 with the same block as section 3: metric cards, case list,
  "Run all evals", "+ New eval case". Cases are owned by the skill and are created by hand only; the Case Editor's
  subtitle names the skill.
- The line under the cards also names the skill version and the host agent: "skill v5 · host Security Reviewer v7 ·
  dataset v2 · …".
- The header's existing "Run on evals" button keeps opening this tab (FR-8).
- Single-case runs (row Run, Run case, Run on save) use the host agent of the skill's latest full run, whatever its
  status, without a dialog (AC-95). With no full run yet, or when that host agent was deleted, the single-case variant
  of the Run eval dialog opens first and asks for the host (AC-96, section 4; amendment 2).
- No agent in the workspace: "Run all evals" and the row Run are disabled with "Create an agent to run skill evals"
  (EC-32).
- No "View full dashboard" link: the dashboards in sections 6 and 7 cover agents only.

## 10. Differences from the design (explains only, no criterion)
- The mockups' "Citation accuracy" / "CITE" is the spec's grounding pass rate; the label stays as drawn.
- The banner drops the mockup's clause "a new false positive slipped in": a precision drop does not prove it.
- "Traces" in the mockups ("17/20 traces", "20-trace gold set") is written "cases".
- Deltas are in points ("↑4 pt"), not fractions ("↑0.04"), on every screen.
- The Eval case modal's skeleton gains `kind` and `end_line`; its Input tab "Files" is read-only; the Diff tab gains a
  Preview view.
- Added, not drawn: the Case-from-finding dialog (section 2), the Run eval dialog with trials and cost estimate
  (section 4), the Cancel run control, the dataset boundary on the trend, the dataset warning, shared-case lines and the
  changed-case list in Compare, the Dataset / Model / Trials / Invalid citations columns.
- Not added although drawn: Learn and Reply to author on FindingCard, the Stats and CI tabs (spec.md, Non-goals).
