# UI: Multi-Agent Review (SPEC-05)

This first part only explains and has no criterion. Source: the six mockups and the HTML design named in
[spec.md](spec.md), "Sources of this spec". Behaviour is in `spec.md`, measures are in section 8. Texts are English
and go through `client/messages/en/`; `runs.json` already holds part of them, and its lines about "every enabled agent" and "p-queue" no
longer fit.

Rules for all sections:
- a duration is shown in seconds with one decimal (`8.2s`), from 60 s as `2m 05s`; only the rows of the picker and the
  elapsed time of a running agent use whole seconds;
- a cost below $1 has four decimals (`$0.0600`), as the PR timeline shows it, from $1 two;
- an unknown value is "—", never 0;
- severity words are `CRITICAL`, `WARNING`, `SUGGESTION`; every status has its word, colour only supports it;
- `{…}` is a value; texts in quotes are exact.

## 1. Agent picker on the PR page
Source: mockup `5f926aa9`. Opens from the existing "Run Review" button of the PR header.
```
PICK AGENTS TO RUN                      Clear
[x] (icon) Security Reviewer              ~6s
[x] (icon) Performance Reviewer           ~6s
[ ] (icon) Test Quality Reviewer   disabled ~9s
------------------------------------------
[ (icon) Run multi-agent review (2)         ]
≈ 8.2s · $0.1100 · from past runs
------------------------------------------
(icon) Configure agents…
```
- The picker replaces the whole earlier menu, "Run all enabled agents" and the one-click agents included. To run one
  agent, only that agent is checked.
- Heading "PICK AGENTS TO RUN" and the text button "Clear", which unchecks all.
- One row per agent, enabled or not, in the order of the agent list: checkbox, common agent icon, name, "disabled" when the
  agent is disabled, estimated time as `~6s`, or "—" without history. A click on the row changes its checkbox and keeps
  the menu open. When the menu opens, the enabled agents are checked, at most the first 8; a disabled one can be checked.
- "Run multi-agent review ({n})" with the number of checked agents; "Configure agents…" leads to the Agents page.
- Totals under the Run button: time of the slowest checked agent, sum of the costs, "from past runs"; with missing history
  also "no history for {n} agent(s)"; without any history only "No estimate yet"; with nothing checked no totals.
- A long list scrolls inside the menu; the Run button and the totals stay visible. A long name is cut with "…", the full
  name is its tooltip and its accessible name.

States:
| State | What is shown |
|---|---|
| Loading agents | skeleton rows with the status text "Loading agents…"; Run inactive |
| Agents not loaded | "Couldn't load the agents." with "Retry" |
| Estimates not loaded | "—" in every row and "No estimate yet"; the run is allowed |
| No agents | "No agents yet — create one", leading to the Agents page; no Run button |
| Nothing checked | Run inactive; "Choose at least one agent" |
| More than 8 checked | Run inactive; "Choose at most 8 agents" |
| PR without a diff | Run inactive; the no-diff notice of section 2 |
| PR merged or closed | first line "Already merged — review is informational"; the run is allowed |
| Starting | Run shows its spinner, the checkboxes are locked |
| Start rejected | the text of section 2, "Start errors", above the Run button |

## 2. Configure run (`/repos/{repoId}/multi-agent/new`)
Source: mockups `e62df6f2` and `fbeebf37`. The address always opens this screen, also when the repository has runs.
```
Multi-Agent Review > Configure run

Run a Multi-Agent Review
Pick a pull request and choose which agents to run — they run in parallel and you
compare their findings side by side.

(1) Pull request
    [ (icon) #482 · Add rate limiting to public API endpoints  v ]

(2) Agents to run                                       Select all
    [x] (icon) Security Reviewer                   8.2s · $0.0600
        Flags secrets, injection, SSRF …
    [ ] (icon) Test Quality Reviewer   disabled                  —
        …
    [ Run multi-agent review (2) ]  ≈ 8.2s · $0.1100 · from past runs

    Previous runs of this pull request
    22 Dec 2026, 14:05 · 3 agents · 41.0s · $0.0123        View results
    22 Dec 2026, 13:58 · 1 agent  · 28.4s · $0.0041        View results
```
- The PR list holds the PRs of the active repository, newest first, with number, title and, when not open, "merged" or
  "closed"; it can be searched by number and title.
- An agent row holds: checkbox, common agent icon, name, "disabled", estimated time and cost, and the agent's
  description, or "No description". All agents are listed; the enabled ones are checked at first, at most the first 8, and
  a disabled one can be checked. A checked row has the accent border besides its checkbox.
- "Select all" checks the enabled agents; when they are all checked it is "Clear" and unchecks all.
- Totals: time of the slowest checked agent, sum of the costs, "from past runs"; with missing history also "no history for
  {n} agent(s)"; without any history only "No estimate yet".
- "Previous runs of this pull request": up to 10 rows; a running one says "running" instead of time and cost; an
  incomplete cost is followed by "+ unknown".
- The address can name the PR and the agents, so that "Start new review" on the results page opens this screen with the PR
  and agents of that run.

States:
| State | What is shown |
|---|---|
| No PR chosen | step 2 is muted: "Pick a pull request first" / "Choose which PR to review above, then select the agents to run on it."; Run inactive, without a number |
| No PRs in the repository | "No pull requests" / "No PRs found for this repo yet. Refresh to sync from GitHub." |
| Files of the PR are loading | Run inactive; status text "Loading the pull request…" |
| PR without a diff | "This pull request has no diff to review." / "Its files have no text changes, or they could not be loaded from GitHub."; Run inactive |
| Loading or failed agents, none, nothing or more than 8 checked | as in section 1; no agents: "Enable agents to run reviews" with the button "Go to Agents" |
| Estimates not loaded | "—" in every row; the run is allowed |
| No previous runs | "No multi-agent run yet" |
| Starting | Run shows its spinner; the PR and the agents are locked |
| Unknown repository | the existing "repository not found" state |

Start errors, next to the Run button, no toast:
| Case | Text |
|---|---|
| `no_diff` | the text of "PR without a diff" |
| `multi_run_in_progress` | "A multi-agent review of this pull request is already running." with the link "View results" |
| An agent or the PR no longer exists | "An agent or the pull request no longer exists. Reload the page." |
| Too many starts | "Too many starts. Try again in a minute." |
| Anything else | "Couldn't start the review. Try again." |

## 3. Results: header and Columns (`/repos/{repoId}/multi-agent/{id}`)
Source: mockup `34fce876`, artboard `ma-cols`. The block of section 4 is below the columns.
```
Multi-Agent Review > #482
[ (icon) Start new review ]  Multi-Agent Review  3 agents · parallel   [ Recent runs v ] [ Columns | Tabs ]
#482  Add rate limiting…        2 of 3 finished · $0.0060 so far, agents only · cost unknown for 1 agent
      commit a1b2c3d   PR head changed since this run

+--------------------------+ +--------------------------+ +--------------------------+
| (icon) Security     (38) | | (icon) Performance       | | (icon) General           |
| done · 28.4s · $0.0060   | | running · 12s            | | failed                   |
|--------------------------| |--------------------------| |--------------------------|
| CRITICAL Hardcoded key   | | Reviewing the diff…      | | OPENROUTER_API_KEY is    |
|   src/config.ts:12       | |                          | | not configured           |
|   Also: General Reviewer | |                          | |                          |
|--------------------------| |--------------------------| |--------------------------|
| View trace    3 findings | | View trace               | | View trace               |
+--------------------------+ +--------------------------+ +--------------------------+
```
Header:
- "Start new review", the only start button of the page; title "Multi-Agent Review", "{n} agents · parallel" ("1 agent"
  for one), "Recent runs", switch "Columns" / "Tabs", with Columns first; PR number and title, linked to the PR page.
- Totals when finished: "{n} agents · {time} total · {cost} agents only", where the time is the one of the longest agent.
  While running: "{done} of {n} finished · {cost} so far, agents only".
- With unknown costs: "· cost unknown for {k} agent(s)" after the cost.
- Commit of the run: "commit {first 7 characters}", linked to the commit on GitHub, always shown. When the PR has another
  head commit by now, the words "PR head changed since this run" follow it, with a warning icon; nothing is hidden or
  locked. File links in every view lead to the commit of the run.

Recent runs: a menu with the up to 10 newest multi-agent runs of the repository, newest first. A row is one link:
"#{number} · {date, time} · {n} agents · {time} · {cost}", with "running" instead of time and cost while it runs and
"+ unknown" after an incomplete cost. The shown run is marked with a check icon and the word "shown". While loading:
"Loading runs…"; on failure: "Couldn't load the runs." with "Retry"; without rows: "No multi-agent run yet". The menu
closes on Escape and returns the focus to its button.

Opening from the sidebar (`/repos/{repoId}/multi-agent`): this address only finds the newest run and goes on to it or to
Configure run.
| State | What is shown |
|---|---|
| Looking for the newest run | the page skeleton with the status text "Loading the multi-agent run…" |
| Runs not loaded | "Couldn't load the multi-agent runs" with "Retry" and "Start new review" |
| Unknown repository | the existing "repository not found" state |

Column:
- Agent name, status word, duration, cost, and the score ring when done (existing colours: 75 and more ok, 50 and more
  warning, below critical; the ring holds the number).
- A finding: severity icon and word, title, `{file}:{line}` or `{file}:{start}-{end}`, "Also: {agents}" when its group has
  findings of other agents, and "Accepted" or "Dismissed" when decided. A press opens it in Tabs.
- Findings are ordered by severity, then file and line. Footer: "View trace" and "{n} finding(s)".
- The columns share the width and stay at least 240 px wide; when they do not fit, the row of columns scrolls sideways,
  not the page. A long column grows with its content.

| Column state | What is shown |
|---|---|
| Preparing or running | status "running" with the time since the start of the run; "Preparing the diff…" in the phase `preparing`, "Reviewing the diff…" in the phase `reviewing` |
| Done, no findings | the score and "No findings." |
| Failed | status "failed"; the error text; without one "The run stopped without an error message." |
| Timed out | status "failed"; "Timed out after 10 minutes"; cost "—" |
| Cancelled | status "cancelled"; "Stopped by you." |
| Results deleted | status "done"; "Results were deleted." |
| Agent deleted | the stored name with "deleted agent"; the results stay |

| Page state | What is shown |
|---|---|
| Loading | a skeleton in the shape of header and columns, with the status text "Loading the multi-agent run…" |
| Not found | "This multi-agent run was not found" with the button "Start new review" (no PR chosen) |
| Not loaded | "Couldn't load this multi-agent run" with "Retry" |
| Refresh failed | the shown data stays; "Couldn't refresh. Showing the last known state." with "Retry" |
| All agents failed | the columns with their errors; section 4 says that there is nothing to compare |
| All agent runs deleted | "The results of this run were deleted" with the button "Start new review" (the PR of the run chosen, agents as at a first opening) |

## 4. Where agents disagree
Source: mockups `34fce876` and `6df3c135`. The same block is below both views.
```
WHERE AGENTS DISAGREE                                   Show only conflicts [ o ]
+--------------------------------------------------------------------------------+
| src/middleware/ratelimit.ts:52   Retry-After header omitted on 429    Conflict |
|--------------------------------------------------------------------------------|
| Security Reviewer        | Performance Reviewer     | General Reviewer         |
| WARNING                  | did not flag             | no result · failed       |
| Retry-After header …     |                          |                          |
|--------------------------------------------------------------------------------|
| > Show 2 original findings                                                     |
+--------------------------------------------------------------------------------+
```
- A row per location: `{file}:{line}` or `{file}:{start}-{end}`, title, and the word "Conflict" when it is one.
- One cell per agent of the run, in the order of the columns:
  - flagged: the highest severity and the titles of all the agent's findings there;
  - "did not flag", without a reason;
  - "no result · failed", "no result · cancelled" or "no result · deleted";
  - "still running".
- "Show {n} original findings" opens the findings of the location, group by group. A group of more than one is headed
  "Similar findings · {agents}". Each finding has its agent, severity, title, lines, confidence, full text and suggested
  fix, unchanged, and a link that opens it in Tabs.
- Many cells wrap to the next line; the page never scrolls sideways because of them.
- "Show only conflicts" is off when the page opens.

| State | What is shown |
|---|---|
| No finished agent yet | "Comparison appears when agents finish." |
| Some agents still running | the locations known so far, with "still running" cells |
| Fewer than 2 agents with a result, nothing running | "Comparison needs at least two agents with a result."; the locations stay below it |
| No agent flagged anything | "No agent flagged anything in this pull request." |
| The switch hides everything | "No conflicts — the agents agree on every flagged location." with the button "Show all locations" |

## 5. Tabs view
Source: mockup `6df3c135`, artboard `ma-tabs`. The finding card is the one of the PR page with two changes: the
optional Learn action, which the PR page does not switch on, and the chevron as a button, on both pages.
```
Security Reviewer 38 | Performance Reviewer 64 | General Reviewer failed
+-----------------------------------------------------------------+
| (38)  Security Reviewer                             View trace  |
|       Two critical exposures: …                8.2s · $0.0600   |
+-----------------------------------------------------------------+
| CRITICAL  Hardcoded Stripe secret key in commit   security    ^ |
|           src/config.ts:12 · 98% conf                           |
|  Line 12 contains a literal string …                            |
|  SUGGESTED FIX                                                  |
|  Move the key to an environment variable …                      |
|  [Accept] [Dismiss] [Learn] [Turn into eval case]               |
+-----------------------------------------------------------------+
  Also: General Reviewer
+-----------------------------------------------------------------+
| WARNING   Retry-After header omitted on 429       bug         v |
+-----------------------------------------------------------------+
```
- One tab per agent: name and score, or the status word when there is no score. Many tabs scroll sideways inside their
  row.
- Agent card: score ring, name, the review's summary or "No summary.", duration, cost, "View trace".
- Finding card, folded: severity, title, category, lines linked to GitHub, confidence in percent, "Accepted" or
  "Dismissed". "Also: {agents}" stands right under the card, not inside it. The first card is open when no finding was
  chosen; a finding opened from Columns or from section 4 is open and scrolled into view.
- The chevron opens and folds the card from the keyboard too; it has a name and an expanded state, and looks as today.
- Open: the full text, "SUGGESTED FIX" when there is one, the actions "Accept", "Dismiss", "Learn", "Turn into eval case".
- Accept, Dismiss and Turn into eval case look and behave as on the PR page's finding card, with the hint "Accept or
  dismiss the finding first".
- Learn is available on every finding, decided or not. While saving, its spinner; then "Learned" with the text "Saved to
  memory. Reviews do not use memory yet." and no further press.
- A failed action raises the one error toast every failed action raises today, and the card keeps its earlier state. For a
  finding that is gone the text is "This finding no longer exists."
- States of an agent without findings: the texts of the column states in section 3.

## 6. Run trace drawer
Source: the mockups show only the "View trace" button; the drawer is the one of the PR page's Agent runs, reused unchanged
with its own texts and number formats (so an unknown token count is 0 here).
- "View trace" opens it over the page from a column (section 3) and from the agent card (section 5), for every status.
  One drawer is open at a time, and closing it returns to the same view.
- Title "Agent run · {agent} · PR #{number}"; below it the start time and "running" or "completed" ("completed" also for a
  failed or stopped run: the real status is in the column and in the log).
- Tab "Trace": configuration, stats (duration, tokens, cost, findings, grounding), findings, prompt assembly, tool calls,
  raw output.
- Tab "Live log": the lines of the run, a filter and "Copy log".
- Footer: "Copy raw output", inactive without raw output; "Stop run" while the agent is running.

| Agent | What the drawer shows |
|---|---|
| Running, shared preparation included | opens on Live log, which grows live; Trace says "Trace is written when the run completes — see the Live log tab." |
| Done | opens on Trace, complete; Live log holds the stored log with every finding the grounding gate dropped |
| Failed | opens on Trace with the configuration, the system prompt and empty results; the log ends with the reason |
| Timed out | as failed; the reason in the log is "Timed out after 10 minutes" |
| Cancelled | as failed; the log says that the run was stopped |
| Interrupted by a server restart | "No trace available yet." and an empty log |

## 7. Differences from the mockups
This section only explains and has no criterion of its own.
- "(4)" on an active Run button without a chosen PR: inactive here.
- Own icon for each agent, "fan-out via worktrees", a verdict sentence on the Configure run card: not shown (owner's
  decision). The agent colour is given by the column order (section 8), not by the agent.
- Costs below $1 have four decimals instead of two. The mockup's score 72 is green in Tabs and yellow in Columns; the
  existing thresholds give a warning colour in both.
- Reasons under "did not flag": not shown (owner's decision 3a).
- Architecture in the comparison, although it was not chosen; Security as "did not flag" at `ratelimit.ts:52`, although it
  flagged that line: both contradict the rest of the mockup and are not followed.
- Reply to author: not shown (spec.md, Non-goals).
- "Configure run" in the header is "Start new review"; it does the same.
- Added: groups ("Also: …", "Similar findings"), totals in the picker, previous and recent runs, commit of the run, every
  state except the happy path.

## 8. Layout
Source: `screen_multiagent.jsx` of the HTML design; for Configure run the owner's mockup. Sizes in px, "18/28/4" is top /
sides / bottom. Where the design breaks a rule of NFR-6 or an earlier decision, the rule or decision wins.

Results page, over the whole width of the content area:
| Part | Measures |
|---|---|
| Side padding | 28 for every block |
| Header | padding 18/28/4, gap 12; title 20 bold; "Recent runs" and the view switch at the right edge |
| Meta row (PR, totals, commit) | padding 14/28, bottom border; PR at the left, totals with the icon at the right edge; text 12.5 |
| Columns area | padding 20/28/40; equal columns, gap 12, at least 240 wide |
| Column | border, radius 9, 2 px top border in the agent colour; header, body and footer divided by borders |
| Column header | padding 12; icon tile 30 x 30, radius 8, agent colour on its 12 % tint; name 12.5 semibold; time and cost in the mono font; score ring 32 at the right |
| Column body and footer | body: padding 12, gap 7; footer: padding 9/12, surface background, "View trace" left, count right |
| Finding in a column | padding 8/10, radius 6, surface background, 2 px left border in the severity colour; title 12 semibold; place in the mono font under it |
| Disagreement block | 22 above it; section label with the switch at the right; cards with gap 10, border, radius 8 |
| Disagreement card | header: padding 10/14, bottom border, code icon, place in the mono font, title 13 semibold; cells: equal width, 1 px dividers, padding 10/14, agent name, then a 7 px dot with the conclusion |
| Tabs | row: side padding 28, bottom border; tab: padding 12/16, the chosen one semibold with a 2 px bottom border in the agent colour |
| Tabs detail | padding 20/28, at most 760 wide; agent card: padding 14/16, radius 9, 3 px left border in the agent colour, score ring 44, 18 below it; finding cards with gap 10 |

Configure run: one centred column about 730 wide; numbered steps, the content of a step indented under its title; the
agent rows, the Run button and the previous runs share the same left edge.

Agent colours, by column order: `#ef4444`, `#f59e0b`, `#3b82f6`, `#8b5cf6`, `#10b981`, then again from the first. They only
decorate: the agent is always named next to them, and no text is written in them.

## 9. Agent runs tab of the PR page
Live log: the tab shows the live log of at most 4 active agent runs at a time. When more are active, the caption "Live log
of {k} of {n} agents" stands at the log, and the next run is connected when one of the shown ones ends. The statuses of all
runs keep refreshing as today.

Link: in the Agent runs list, a run that belongs to a multi-agent run has the text link "View multi-agent run" under its agent
name, for every status. A press opens the results page and not the trace that a press on the row opens. A run without a
multi-agent run looks as today.
