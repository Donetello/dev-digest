# Measurement: one agent against three (SPEC-05, AC-59, AC-60)

Date: 2026-12-22, local time (UTC+2). Both runs were started in the browser from Configure run, in this order: first the
run with 1 agent, five minutes later the run with 3 agents. The figures are those of the results pages, the stored traces
(`GET /runs/:id/trace`) and `GET /pulls/:id/intent`; the pages round them.

**PR:** `Donetello/pomrok` #12 "Add Pomrok uptime and player monitoring", 25 changed files, merged.
**Commit:** `b3926791dde659940a215bfd704a381292f06f42`; both pages show `b392679`.
**Model of all agents:** `deepseek/deepseek-v4-flash` through OpenRouter.

## Run 1: one agent
Started 23:24:28. Address: `/repos/ce91aa6f-6e71-45a5-8e85-3cf3c87c4dbb/multi-agent/7c613374-417e-429e-917d-71d520d4bd8e`

| Agent | Status | Duration | Tokens in | Tokens out | Cost | Findings | Grounding |
|---|---|---|---|---|---|---|---|
| Test Quality Reviewer | done | 7,345 ms | 25,008 | 1,350 | $0.002493720 | 5 | 5/5 passed |

**Total:** 7,345 ms, $0.002493720 (agents only). **Intent step:** from cache.

## Run 2: three agents, the same one among them
Started 23:29:36. Address: `/repos/ce91aa6f-6e71-45a5-8e85-3cf3c87c4dbb/multi-agent/d7582831-8610-4842-ab4c-3acddfb1afb5`

| Agent | Status | Duration | Tokens in | Tokens out | Cost | Findings | Grounding |
|---|---|---|---|---|---|---|---|
| Security Reviewer | done | 203,788 ms | 23,847 | 32,896 | $0.004941482 | 0 | 0/0 passed |
| Performance Reviewer | done | 3,281 ms | 25,308 | 339 | $0.000532404 | 0 | 0/0 passed |
| Test Quality Reviewer | done | 15,066 ms | 25,008 | 3,264 | $0.001050336 | 15 | 15/15 passed |

**Total:** 203,788 ms (the longest agent), $0.006524222 (agents only). **Intent step:** from cache.

The stored intent of the PR was derived on 2026-12-15 by the same model and cost $0.00021042 then; neither run paid for it.

## Ratios, run 2 to run 1
| | Calculation | Ratio |
|---|---|---|
| Time | 203,788 / 7,345 | 27.75 |
| Cost | 0.006524222 / 0.002493720 | 2.62 |
| Time of the shared agent alone | 15,066 / 7,345 | 2.05 |
| Cost of the shared agent alone | 0.001050336 / 0.002493720 | 0.42 |

The agents did run in parallel: their durations add up to 222,135 ms and the run took 203,788 ms, exactly the longest one.
Parallel execution saved 18,347 ms here; the run is as slow as its slowest agent.

## What influenced the figures
- **Length of the answers, the strongest influence.** Security Reviewer generated 32,896 tokens and found nothing: 203.8 s and
  76 % of the cost of run 2. Test Quality Reviewer generated 3,264 tokens instead of 1,350 for the same prompt.
- **Provider caching.** Test Quality Reviewer sent the same 25,008 tokens twice; the second time it cost 42 % of the first
  although its answer was longer. The provider's cache is the likely reason; the stored figures do not show cached tokens.
- **Shared preparation.** The diff and the intent are loaded once per run. The intent came from the cache in both runs, so it
  adds nothing to either side.
- **Other load.** From 23:32:25 until 23:33:27 another run of 8 agents (PR #1) used the same provider. Only Security
  Reviewer was still running then.
- **One pair is one sample.** With this model the same agent varies by a factor of two or more, so these ratios describe
  this pair and are not a forecast.

## Attempts that are not in the figures
- 23:15, General Reviewer alone: done after 523.5 s, 72,958 tokens out, $0.0119. Not used: other runs were going on at the
  same time.
- 23:24:49, the three agents of run 2: two of them became `failed` without an error text. The server unit tests of another
  worktree started the app against the same database, and an API that starts marks all `running` runs as failed.
- 23:26:26, the same three agents: Security Reviewer was stopped by hand after three minutes.
