# Spec: Agent Performance - which agents earn their keep, over one period
Spec ID: SPEC-06
Status: draft (built on the owner's request of 2026-12-26; this text was not reviewed yet)
Supersedes: none

## Problem and user
A developer runs several review agents and cannot see which ones are worth their cost: runs, costs and decisions on
findings are stored, but no screen adds them up. This feature adds the **Stats** tab of an agent and the global **Agent
Performance** screen. Both read what is already stored; opening, sorting or expanding never starts a review or a model call.

## Aggregation rules
One function computes the numbers of both screens (`server/src/modules/performance/domain.ts`), so they cannot disagree.

| Number | Rule |
|---|---|
| Period | `from` inclusive, `to` exclusive, compared with the start of a run (`agent_runs.ran_at`). No `to` means "until now" |
| 1 day / 30 days / custom | Whole calendar days in the viewer's time zone: today; today and the 29 days before; the chosen days, both included |
| Runs | Every run that ended: done, failed, cancelled; local and CI. A run that is still going is not counted |
| Total cost | Sum of the recorded costs of the counted runs; `null` when none has a cost. Runs without a cost are counted and shown next to it |
| Avg cost | Total cost / runs with a recorded cost |
| Avg duration | Mean over the runs that are done and have a duration: a run that failed at once is not a fast one |
| Accept rate | accepted / (accepted + dismissed) over the findings of the counted runs. Undecided findings are not in it; `null` without a decision. CI runs keep only counts of findings, so nobody can decide on them |
| Avg accept rate | The same formula over all agents together, not the mean of their rates |
| Small sample | Fewer than 10 decisions |
| Most-active agent | Most runs in the period; on a tie the one with the latest run, and the tie is named |
| Cost breakdown | The same runs grouped by agent and by model; each breakdown adds up to the total cost |
| Agents that are gone | Runs of a deleted agent, or of a CI agent that is not installed here, stay in the totals as rows of their own, marked "not in this workspace", without View |
| Period before | Equally long, ending where the period starts. Days that have not come do not count towards the length |

### Where a cost comes from
- **billed**: the provider returned the amount charged with every answer of the run (OpenRouter `usage.cost`).
- **estimate**: anything else - computed by DevDigest from token prices, or recorded before the source was stored.

DevDigest does not read invoices, and the screens say so.

## Goals and stories
- G-1 / US-1. As a developer I compare all agents over one period, to see which are worth their cost.
- G-2 / US-2. As a developer I open one agent and see the same numbers with the runs behind them.
- G-3 / US-3. As a developer I can tell what was charged from what DevDigest estimated.

## Acceptance criteria
- **AC-1** (US-2). Runs, average cost, average duration and accept rate of an agent are the same on both screens for the
  same period.
  Verify: test - every agent of a workspace, both endpoints, one period -> equal totals to the last digit.
- **AC-2** (US-1). Total cost equals the sum over the agents and the sum over the models.
  Verify: test - runs of present and of missing agents, with and without a cost -> both sums equal the total.
- **AC-3** (US-1). The most-active agent is chosen by runs in the period, not by cost or by all-time runs; a tie is named.
  Verify: test - one agent with more runs in the period, another with a higher cost and more runs in all time.
- **AC-4** (US-1, US-2). An agent without runs keeps its row, with "No runs in this period" instead of numbers. A period
  without runs, and a workspace (or an agent) that never had a run, each have their own text.
  Verify: test - the three cases on both screens.
- **AC-5** (US-1, US-2). While loading, and after an error or a failed refresh, no number is shown.
  Verify: test - a pending request, a failing one, and a failing one after a good one.
- **AC-6** (US-1). Both endpoints are GET, work without any model key and write nothing; sorting and expanding send no request.
  Verify: test - models that throw, equal tables before and after, one request after sorting and expanding.
- **AC-7** (US-3). Every cost says whether it is billed, an estimate, or partly both; a mixed total shows both amounts, and
  each part of a mixed breakdown its own source.
  Verify: test - a run, a CI artifact with the source and one without it -> the stored source; the texts on the screen.
- **AC-8** (US-1). The accept rate always shows its denominator. Agents with a small sample are marked and stay below the
  ranked ones in either sort direction, ordered by the number of decisions, not by the rate.
  Verify: test - 1 of 1, 5 of 8, and two agents with enough decisions, sorted both ways.
- **AC-9** (US-2). View opens the Stats tab of the agent with the same period.
  Verify: test - the address of View for a custom period.

### Traceability
| Goal | Story | Source | Criteria |
|---|---|---|---|
| G-1 | US-1 | request; course task "Agent Performance"; mockup | AC-2, AC-3, AC-4, AC-5, AC-6, AC-8 |
| G-2 | US-2 | request; course task: same numbers as Stats | AC-1, AC-4, AC-5, AC-9 |
| G-3 | US-3 | course task: estimate or billed | AC-7 |

## Non-goals
Reconciliation with invoices; per-agent accept-rate trend; findings of CI runs (their texts are not stored).
