# Spec: Multi-Agent Review - one PR, several reviewers, one comparable result
Spec ID: SPEC-05
Status: approved
Supersedes: none

## Problem and user
The user is a developer who reviews pull requests in DevDigest with several specialised agents. One PR can hold a
security risk, a performance problem and a broken domain rule at once, and one agent rarely sees all three. Today the
user can start one agent or all enabled ones from the PR page, and gets separate reviews in a list:
- nothing ties the runs of one start together, so there is no place to compare them (`multi_agent_runs` exists in the
  database, but no code reads or writes it: `server/src/db/schema/runs.ts`);
- the same problem reported by two agents is read twice, and a problem that only one agent saw looks like any other;
- the agents run one after another (`server/src/modules/reviews/run-executor.ts`, `executeRuns`), so one agent whose
  model never answers holds back all the following ones (`server/INSIGHTS.md`, ordinary review without a deadline);
- the time and price of a start are not visible before it.

With this feature the user picks a PR and a set of agents, sees what past runs cost, and starts them together. One page
shows each agent live, groups similar findings without hiding their authors or texts, and shows where the agents
disagree. The price of the run is shown as it is, including what is not known.

## Goals / Non-goals
**Goals**
- G-1. The user starts a chosen set of agents on one PR, from the PR page or from Configure run, and sees an estimate of
  time and cost taken from past runs before starting.
- G-2. The agents of one start run in parallel and belong to one parent run; the failure, hang or stop of one leaves the
  results of the others intact.
- G-3. Similar findings are grouped, every code location shows the conclusion of every agent, and every finding stays
  available with its original text and author.
- G-4. The user acts on a finding (Accept, Dismiss, Learn, Turn into eval case) on the results page.
- G-5. Tokens, cost and grounding-gate decisions of every agent can be explained, and a measurement "one agent against
  three agents on the same PR" is recorded with its actual figures.
- G-6. Every agent run carries the attribution that worktree B (Export to CI, SPEC-06) relies on.
- G-7. The user gets back to the results of an earlier multi-agent run from the sidebar, the results page and the PR page.

**Non-goals**
- An explanation why an agent did not flag a place. The mockup shows one ("Not a security concern."), but agents return
  only findings; a reason would have to be invented or paid for - owner's decision 3a, 2026-12-22.
- Comparing findings with a model or embeddings - owner's decision 1a, 2026-12-22.
- Parallel execution of ordinary reviews: `POST /pulls/:id/review` stays sequential - owner's decision 5b, 2026-12-22.
- `server/src/modules/ci/`, `agent-runner/` and `contracts/eval-ci.ts` - worktree B.
- Using saved learnings in reviews, the Memory screen, editing or deleting a learning, and a Learn button on the PR page.
  Learn only stores - owner's decision 6a, 2026-12-22.
- Reply to author, drawn in the Tabs mockup but not in the owner's requirements - owner's decision, 2026-12-22.
- A second view of traces or logs. The owner wants a simple implementation (2026-12-22), so the run trace drawer of the PR
  page is reused unchanged: no log inside the columns, no new route for traces or logs, no change of the drawer's look.
- A "Stop all" button for a whole multi-agent run - later, owner's decision, 2026-12-22. Each agent is stopped by itself.
- A separate deadline for the shared preparation (diff and intent), and any deadline for ordinary reviews. One limit of 10
  minutes covers a whole multi-agent run (AC-67) - owner's decision, 2026-12-22.
- The time of the preparation and the cost of the intent step as figures of a multi-agent run. The time is visible in the
  log only, the cost is written down only in the measurement record - owner's decision, 2026-12-22.
- A guarantee against two Learn requests for one finding at the same moment (AC-48) - owner's decision, 2026-12-22.
- Memory, Agent Performance, CI Runs, Compose review and notifications, seen in the mockups - owner's request.
- New MCP tools. `mcp` keeps using `POST /pulls/:id/review` with one agent.
- A second review of the merged result by a model, or one merged verdict for the PR - not requested.

## User stories
- **US-1.** As a reviewer on the PR page, I want to check the agents to run and start them together, so that I get wide
  coverage in one step.
- **US-2.** As a reviewer, I want a Configure run screen with the PR, the agents and an estimate of time and cost, so that
  I decide what to pay before I pay it.
- **US-3.** As a reviewer, I want the agents to run side by side with a live status each, so that a slow or failed agent
  does not cost me the results of the others.
- **US-4.** As a reviewer, I want similar findings grouped and the disagreements shown per code location, so that I read
  each problem once and know who saw it and who did not.
- **US-5.** As a reviewer, I want to read a finding in full and decide on it on the results page, so that I do not have to
  look for it on the PR page.
- **US-6.** As the person who pays, I want the real price, tokens and gate decisions of each agent, and a recorded
  comparison of one agent with three, so that I can judge whether more agents are worth it.
- **US-7.** As the developer of worktree B, I want every agent run to say which agent made it and whether it belongs to a
  multi-agent run, so that CI ingest can use the same attribution.
- **US-8.** As a reviewer, I want to get back to the results of an earlier multi-agent run without starting a new one, so
  that I do not pay twice for the same review.

### Workflow
```mermaid
flowchart TD
  N["Sidebar: Multi-Agent Review"] -->|"the repository has runs"| D["Results page"]
  N -->|"no run yet"| B["Configure run: PR and agents"]
  P["PR page: Agent runs"] -->|"View multi-agent run"| D
  D -->|"Start new review"| B
  A["PR page: agent picker"] -->|"Run multi-agent review"| C{"Start accepted?"}
  B -->|"Run multi-agent review"| C
  C -->|"no: reason shown in place"| B
  C -->|"yes"| D
  D -->|"preparation"| E{"Prepared?"}
  E -->|"no diff, or 10 minutes over"| F["Every agent failed with the reason"]
  E -->|"yes"| G["Agents run in parallel"]
  G -->|"answer accepted"| H["Agent done"]
  G -->|"model or key error"| I["Agent failed"]
  G -->|"10 minutes since the start of the run"| I
  G -->|"user stops it"| J["Agent cancelled"]
  H -->|"findings"| K["Groups and disagreements"]
  I -->|"no result"| K
  J -->|"no result"| K
  K -->|"open a finding"| L["Accept, Dismiss, Learn, Eval case"]
```

## Acceptance criteria (EARS)
Terms used below:
- **multi-agent run** - the parent run made by one start; **agent run** - the run of one agent inside it;
- **finished** - an agent run with the status `done`, `failed` or `cancelled`; a multi-agent run is finished when all its
  agent runs are;
- **closing an agent run** - giving it its final status, reason and stored log before its model has answered. It is one
  behaviour of the server, used by Stop run and by the deadline (AC-81);
- **agent with a result** - an agent run with the status `done` whose review still exists;
- **location** - a place in one file where at least one agent with a result has a finding (AC-34).

**US-1 - start from the PR page**
- **AC-1** (ubiquitous, US-1). The client agent picker on the PR page shall show the elements, texts and states listed in
  `ui.md`, section 1, in place of the whole earlier Run Review menu.
  Verify: demonstration - open the menu with several agents, with none, and on a merged PR -> each matches section 1;
  "Run all enabled agents" and the one-click agents are gone.
- **AC-2** (event-driven, US-1, US-2). WHEN the user presses "Run multi-agent review (N)", the client shall start one
  multi-agent run with exactly the N checked agents.
  Verify: test - check 2 of 3 agents and press the button -> one start request with those 2 agents.
- **AC-3** (event-driven, US-1, US-2). WHEN a start is accepted, the client shall open the results page of the new
  multi-agent run.
  Verify: test - an accepted start from the picker and from Configure run -> the address is the one of the new run.
- **AC-4** (unwanted behavior, US-1, US-2). IF a start is rejected, THEN the client shall show the reason in place, with
  the text of `ui.md`, section 2, and with the selection unchanged.
  Verify: test - the start is answered with 422 `no_diff` -> the text is shown next to the button, no toast appears, the
  same agents are checked.
- **AC-5** (state-driven, US-1, US-2). WHILE no agent or more than 8 agents are checked, the client shall keep the Run
  button inactive and name the reason.
  Verify: test - 0 checked -> inactive with "Choose at least one agent"; 9 checked -> inactive with the limit text.

**US-2 - Configure run**
- **AC-6** (ubiquitous, US-2). The client Configure run screen shall show the elements, texts and states listed in
  `ui.md`, section 2.
  Verify: demonstration - open the screen without a PR, then choose a PR with history and one without -> matches.
- **AC-7** (event-driven, US-2). WHEN the user chooses a PR, the client shall request the PR's details, which makes the
  server store the PR's current files.
  Verify: test - choose a PR never opened before -> its details are requested before the Run button becomes active.
- **AC-8** (unwanted behavior, US-1, US-2). IF the chosen PR has no diff text, THEN the client shall show the no-diff
  notice and keep the Run button inactive.
  Verify: test - a PR whose files have no patch -> the notice is shown and no start request can be sent.
- **AC-9** (ubiquitous, US-1, US-2). The server shall estimate the duration and the cost of an agent as the median
  duration and the median known cost of its up to 5 newest `done` local agent runs made with the agent's current
  provider and model, over all PRs; with an even count the median is the mean of the two middle values.
  Verify: test - `done` runs of 6, 7, 8, 9 and 30 s, one older run, one failed run, one CI run and one run with another
  model -> 8 s; no other run changes the result.
- **AC-10** (unwanted behavior, US-1, US-2). IF an agent has no run that counts for an estimate, or none with a known
  cost, THEN the server shall return the missing value as null.
  Verify: test - an agent without runs -> both null; runs without a price -> duration known, cost null.
- **AC-11** (ubiquitous, US-1, US-2). The client shall show, for the checked agents, the largest estimated duration as the
  time and the sum of the estimated costs as the cost, in the agent picker and on the Configure run screen alike.
  Verify: test - on both: 8.2 s / $0.06 and 7.4 s / $0.05 checked -> "≈ 8.2s · $0.1100"; uncheck the first -> "≈ 7.4s ·
  $0.0500".
- **AC-12** (unwanted behavior, US-1, US-2). IF a checked agent has a missing estimate, THEN the client shall name the
  number of such agents next to the totals, in the agent picker and on the Configure run screen alike.
  Verify: test - on both: 2 agents with history and 1 without -> the totals of the 2 and "no history for 1 agent".
- **AC-13** (event-driven, US-2, US-8). WHEN a PR is chosen, the client Configure run screen shall list the up to 10
  newest multi-agent runs of that PR with a link to the results of each.
  Verify: test - a PR with 2 multi-agent runs of 1 and 3 agents, and another PR with 1 -> two rows, newest first, with
  agent count, time, cost.
- **AC-14** (event-driven, US-8). WHEN the user opens "Multi-Agent Review" in the sidebar, the client shall open the
  results of the newest multi-agent run of the active repository, or Configure run when the repository has none.
  Verify: test - a repository with 2 runs -> the newer one, also while it is running; without runs -> Configure run; the
  back button leads to the page before; Configure run opened by its own address stays Configure run.

**US-3 - parallel execution and live status**
- **AC-15** (event-driven, US-3). WHEN `POST /pulls/:id/multi-agent-run` names 1 to 8 different agents of the workspace,
  the server shall answer 202 with the id of a new multi-agent run and one agent run in the status `running` per agent.
  Verify: test - start 3 agents -> 202, one parent, 3 agent runs that refer to it; start 1 agent -> one parent, 1 run.
- **AC-16** (unwanted behavior, US-3). IF the start names no agent, more than 8, the same agent twice or a malformed id,
  THEN the server shall answer 422 and store nothing.
  Verify: test - each of the four bodies -> 422 and no new multi-agent run or agent run.
- **AC-17** (unwanted behavior, US-3). IF the diff of the PR has no changed file, THEN the server shall answer 422 with
  the code `no_diff`, store nothing and call no model.
  Verify: test - a PR without a clone and without stored patches -> 422 `no_diff`, no new rows, no model request.
- **AC-18** (unwanted behavior, US-3). IF the PR or one of the named agents does not exist in the workspace, THEN the
  server shall answer 404 and store nothing.
  Verify: test - 2 known agents and 1 unknown -> 404 and no new rows; an unknown PR -> 404.
- **AC-19** (unwanted behavior, US-3). IF a multi-agent run of the same PR is not finished, THEN the server shall answer
  409 with the code `multi_run_in_progress` and the id of that run.
  Verify: test - start twice while the models have not answered -> one 202, one 409 with the id of the first.
- **AC-20** (ubiquitous, US-3). The server shall prepare the diff and the intent once per multi-agent run and share them
  among all its agents.
  Verify: test - start 3 agents on a PR without a stored intent -> one diff load, one intent request, the same diff in
  all three prompts.
- **AC-21** (event-driven, US-3). WHEN the shared preparation of a multi-agent run is done, the server shall start all its
  agents that are still `running`, without waiting for one another.
  Verify: test - 3 agents whose models do not answer yet -> all 3 model requests are open at the same time; one agent
  stopped during the preparation -> 2 requests.
- **AC-22** (ubiquitous, US-3). `POST /pulls/:id/review` shall keep its request, response, sequential execution, Stop run
  and stored data, except for the agent name of AC-61, and create no multi-agent run.
  Verify: test - `{agentId}` and `{all: true}` -> same answers as before, one model request at a time, no parent, no
  deadline; stopping such a run behaves as before.
- **AC-23** (unwanted behavior, US-3). IF an agent of a multi-agent run fails, THEN the server shall set only that agent
  run to `failed`, with its error text.
  Verify: test - 3 agents, the second model answers with an error -> `done`, `failed` with the text, `done`; the reviews
  and findings of the other two are stored.
- **AC-24** (state-driven, US-3). WHILE an agent of a multi-agent run is still running, the server shall return the
  complete results of the agents that are done.
  Verify: test - one model has not answered yet -> the other two columns have status `done`, score, cost and findings.
- **AC-25** (unwanted behavior, US-3). IF the shared diff preparation fails after the start was accepted, THEN the server
  shall set every agent run of the multi-agent run to `failed` with the reason.
  Verify: test - loading the diff fails after the start -> all agent runs `failed` with the same reason.
- **AC-26** (event-driven, US-3). WHEN the user stops one agent run of a multi-agent run, the server shall close only that
  agent run, with the status `cancelled`.
  Verify: test - stop the second of 3 running agents -> `done`, `cancelled`, `done`.
- **AC-27** (unwanted behavior, US-3). IF the server starts and finds agent runs of a multi-agent run in the status
  `running`, THEN the server shall set them to `failed`, which finishes the multi-agent run.
  Verify: test - one `done` and one `running` agent run, restart -> `done` and `failed`; a new start is accepted.
- **AC-28** (ubiquitous, US-3). The client results page shall show the header and the Columns view as listed in `ui.md`,
  section 3.
  Verify: demonstration - run 3 agents, one of which fails -> running, done and failed columns match section 3; a running
  column says "Preparing the diff…" during the shared preparation and "Reviewing the diff…" after it.
- **AC-29** (event-driven, US-3). WHEN the status of an agent run changes, the client results page shall show the new
  status and its results within 5 seconds, without a reload.
  Verify: demonstration - watch a run with 3 agents -> each column changes on its own, at most 5 s after its run ended.
- **AC-30** (unwanted behavior, US-3). IF an agent run fails while the results page is open, THEN the client shall show
  the error text in the column of that agent and raise no toast for it, except the one the run trace drawer raises today
  while it is open on that agent.
  Verify: test - an agent fails with the drawer closed, and with the drawer open on another agent -> the text is in the
  column, no toast is shown.
- **AC-31** (event-driven, US-3, US-6). WHEN the user presses "View trace" of an agent, the client shall open the existing
  run trace drawer for that agent run as listed in `ui.md`, section 6: with the live log while it runs, and with its
  stored trace and log as soon as it is done, failed, cancelled or timed out (exception: EC-12).
  Verify: test - View trace on a running, done, failed, cancelled and timed-out agent -> the live log with Stop run; for
  the others the stored log, with the reason of the failure, stop or timeout.
- **AC-32** (event-driven, US-3). WHEN the results page is reloaded or opened from its address, the client shall show the
  same multi-agent run, view, selected agent tab and open trace.
  Verify: test - open Tabs, the second agent and its trace, reload -> the same state.

**US-4 - groups and disagreements**
- **AC-33** (ubiquitous, US-4). The server shall treat two findings of a multi-agent run as similar only when all three
  hold: the same file path; line ranges that overlap, both ends included; similar titles. Titles are similar when their
  word sets are equal and not empty, or when they share at least 2 words and these are at least 50 % of the smaller set.
  Words are the lower-cased runs of letters and digits, without a, an, the, in, on, of, to, for, and, or, is, are, with,
  by, at, from.
  Verify: test - on overlapping lines of one file: "Retry-After header omitted on 429" and "Missing Retry-After header" ->
  similar; "Division by zero in `rewardFor` when `rounds` is 0" and "Division by zero when rounds is 0 produces infinite
  gold" (a real pair from the local database) -> similar; "Retry-After header omitted on 429" and "429 body has no
  machine-readable error code" -> not similar; the first pair in two files, or on lines 10-12 and 13-15 -> not similar.
- **AC-34** (ubiquitous, US-4). The server shall combine findings of one file whose line ranges overlap, directly or
  through other findings, into one location that spans from their smallest to their largest line.
  Verify: test - ranges 10-12, 12-15 and 15-20 -> one location 10-20; 30-31 -> a second one.
- **AC-35** (ubiquitous, US-4). The server shall put findings that are similar, directly or through other findings, into
  one group, and return every finding in exactly one group of exactly one location.
  Verify: test - A similar to B, B similar to C, D alone -> groups {A, B, C} and {D}; the number of findings in all groups
  equals the number of findings in all columns.
- **AC-36** (ubiquitous, US-4). The server shall return every grouped finding with its own unchanged title, rationale,
  suggestion, severity, confidence, lines and agent.
  Verify: test - two grouped findings with different texts and severities -> both returned as stored, each with its agent.
- **AC-37** (ubiquitous, US-4). For every location, the server shall return one conclusion for every agent of the
  multi-agent run: `flagged` with the highest severity of that agent's findings there, `did_not_flag`, `no_result` or
  `running`.
  Verify: test - 4 agents: one with a WARNING and a SUGGESTION there, one done without a finding there, one failed, one
  running -> `flagged` WARNING, `did_not_flag`, `no_result`, `running`.
- **AC-38** (unwanted behavior, US-4). IF an agent failed, was stopped or has lost its review, THEN the server shall
  return `no_result` for it, never `did_not_flag`.
  Verify: test - a failed, a cancelled and a deleted-review agent -> `no_result` for all three at every location.
- **AC-39** (ubiquitous, US-4). The server shall mark a location as a conflict when at least two agents have a result
  and, among those agents, at least one did not flag the location or the severities of their conclusions differ.
  Verify: test - WARNING + did not flag -> conflict; CRITICAL + WARNING -> conflict; WARNING + WARNING -> none; WARNING +
  failed -> none, because only one agent has a result.
- **AC-40** (ubiquitous, US-4). The server shall order the locations: different severities first, then flagged by some
  agents only, then no conflict; inside each by severity from CRITICAL down, then file, then line.
  Verify: test - one location of each kind, stored in reverse order -> returned in the stated order.
- **AC-41** (ubiquitous, US-4). The server shall compute similarity, groups, locations and conflicts by code, with no
  model call.
  Verify: test - read a finished run while every model call is made to fail -> the full result is returned.
- **AC-42** (ubiquitous, US-4). The client block "Where agents disagree" shall show the elements, texts and states listed in
  `ui.md`, section 4.
  Verify: demonstration - a run with a conflict, an agreement and a failed agent -> matches section 4.
- **AC-43** (state-driven, US-4). WHILE "Show only conflicts" is on, the client shall show only the locations marked as a
  conflict; while it is off, all locations.
  Verify: test - 2 conflicts and 1 agreement -> 3 locations off, 2 on.
- **AC-44** (ubiquitous, US-4). The client shall name, on every finding whose group holds findings of other agents, those
  agents ("Also: Performance Reviewer").
  Verify: test - a group of 2 agents -> each of the two cards names the other; a finding alone in its group -> no line.

**US-5 - detail and actions**
- **AC-45** (ubiquitous, US-5). The client Tabs view shall show the elements, texts and states listed in `ui.md`,
  section 5.
  Verify: demonstration - open Tabs for a done, a running and a failed agent -> matches section 5.
- **AC-46** (event-driven, US-5). WHEN the user presses Accept or Dismiss, the server shall store the decision for that
  finding only, not for the other findings of its group.
  Verify: test - accept one finding of a group of 2 -> only it is accepted.
- **AC-47** (event-driven, US-5). WHEN the user presses Learn on a finding, decided or not, the server shall store one
  learning in memory for the repository of the PR, with the finding's unchanged title, rationale and suggestion as
  content, its confidence, and the PR number, file, lines and agent name as source.
  Verify: test - learn an undecided, an accepted and a dismissed finding -> one memory record each, kind `learning`, scope
  `repo`, with that content and source.
- **AC-48** (unwanted behavior, US-5). IF a learning made from the same finding exists, THEN the server shall return that
  one and store nothing new.
  Verify: test - learn twice, one after the other -> one record, the same id in both answers.
- **AC-49** (ubiquitous, US-5). The client shall show, on a finding with a stored learning, "Learned" instead of the
  Learn button, also after a reload.
  Verify: test - learn, reload -> "Learned"; the other findings still show Learn.
- **AC-50** (ubiquitous, US-5). The server shall send no stored learning to a model.
  Verify: test - learn a finding, run a review of the same repository -> no prompt holds the learning.
- **AC-51** (event-driven, US-5). WHEN the user presses "Turn into eval case" on an accepted or dismissed finding, the
  client shall open the existing Case-from-finding dialog for it.
  Verify: test - an accepted finding -> the dialog opens; an undecided one -> the hint, no dialog.

**US-6 - price, trace, measurement**
- **AC-52** (ubiquitous, US-6). The run trace drawer of a `done` agent run shall show its tokens in and out, its cost, the
  "N/M passed" result of the grounding gate and, in its log, the title and the reason of every finding the gate dropped.
  Verify: test - a run with 3 findings, 1 of them outside the diff -> tokens, cost, "2/3 passed", and one log line with
  the dropped title and reason.
- **AC-53** (ubiquitous, US-6). The server shall return as the total cost of a multi-agent run the sum of the known costs
  of its agent runs; the intent step is not part of it.
  Verify: test - $0.06, $0.05 and one failed run without a cost -> total $0.11.
- **AC-54** (unwanted behavior, US-6). IF the cost of a finished agent run is unknown, THEN the client shall mark the total
  cost as incomplete.
  Verify: test - 2 known costs and 1 failed run -> "$0.1100 agents only · cost unknown for 1 agent"; never "$0" for the
  unknown one; an agent that is still running is not counted.
- **AC-55** (ubiquitous, US-6). The client results page shall label the total cost of the run "agents only".
  Verify: test - a running and a finished run -> the label stands after the total; no intent cost is shown.
- **AC-56** (event-driven, US-6). WHEN a multi-agent run is finished, the server shall return as its total duration the
  longest known duration of its agent runs, or null when none is known.
  Verify: test - 1 s of preparation and agents of 2 s and 4 s in parallel -> 4 s; one more agent without a stored
  duration -> still 4 s.
- **AC-57** (state-driven, US-6). WHILE a multi-agent run is not finished, the server shall return its total duration as
  null.
  Verify: test - one agent still running -> null.
- **AC-58** (ubiquitous, US-6). Starting a multi-agent run shall be the only action of this feature that calls a model.
  Verify: test - open Configure run and the results page, use every action on a finding -> no model request.
- **AC-59** (ubiquitous, US-6). The measurement record, `measurement.md` in the folder of this spec, shall hold, for two
  multi-agent runs on the same PR and with the same stored head commit (AC-69), one with 1 agent and one with 3 agents of
  which that agent is one: the PR and commit, date, order of the two runs, agents and models; per agent its duration,
  tokens in and out, cost, findings and grounding result; per run its address, total duration and total cost, and the cost
  of its intent step or "from cache".
  Verify: inspection - compare the record with the two results pages and the traces, and the intent cost with the stored
  intent of the PR (`GET /pulls/:id/intent`) -> all figures are there and equal, and both pages show the same commit.
- **AC-60** (ubiquitous, US-6). The measurement record shall give the time and cost ratios computed from its own figures
  and name what could have influenced them (provider caching, shared preparation, length of the answers).
  Verify: inspection - recompute both ratios from the record -> the same numbers, whatever they are; no expected value
  is quoted as the result.

**US-7 - attribution, old data and boundaries**
- **AC-61** (event-driven, US-7). WHEN an agent run is created by a multi-agent run or by `POST /pulls/:id/review`, the
  server shall store with it the agent's name at that moment.
  Verify: test - start both ways, rename the agent -> both runs still have the old name.
- **AC-62** (ubiquitous, US-7). The server shall store with every agent run a reference to its multi-agent run, empty for
  runs that have none.
  Verify: test - a multi-agent run -> every agent run refers to it; an ordinary review -> empty.
- **AC-63** (unwanted behavior, US-7). IF the agent of an agent run was deleted, THEN the server shall return the stored
  name in the multi-agent result and in `GET /pulls/:id/runs`.
  Verify: test - run, delete the agent, read both -> the name is there.
- **AC-64** (unwanted behavior, US-7). IF an agent run has no stored name because it is older than this feature, THEN the
  server shall answer as today: with the current name of the agent, or null when the agent is gone.
  Verify: test - an old run with a living agent -> its current name; with a deleted agent -> null and no error.
- **AC-65** (event-driven, US-3). WHEN an agent run is deleted on the PR page, the server shall leave it out of its
  multi-agent run and compute groups, conflicts and totals from the remaining ones.
  Verify: test - delete 1 of 3 runs -> 2 columns, 2 conclusions per location, the total of 2.
- **AC-66** (ubiquitous, US-7). The two copies of `contracts/observability.ts`, and those of `contracts/trace.ts`, shall
  stay identical.
  Verify: test - run the shared-contract check -> no new difference.

**Added with the owner's answers to the draft (the numbers continue, the story is in brackets)**
- **AC-67** (unwanted behavior, US-3). IF a multi-agent run is not finished 10 minutes after its start, shared preparation
  and retries included, THEN the server shall close every agent run that is still `running`, with the status `failed` and
  the error "Timed out after 10 minutes".
  Verify: test - 3 agents, preparation takes 1 minute, one model never answers -> 10 minutes after the start that run is
  `failed` with the text and an unknown cost, the others are `done`, and a new start is accepted; a preparation that
  never ends -> all 3 are `failed` with the text.
- **AC-68** (unwanted behavior, US-3). IF the model of an agent run answers after that run was closed, THEN the server
  shall leave the status, error, cost, trace, review and findings of that run unchanged.
  Verify: test - the model answers after the deadline, and after Stop run -> still `failed` or `cancelled` with an unknown
  cost and the same stored log, no review, no finding.
- **AC-69** (event-driven, US-3, US-6). WHEN a multi-agent run is created, the server shall store with it the head commit
  that the PR has in DevDigest at that moment.
  Verify: test - start, then let the PR get a new head -> the run still returns the first commit.
- **AC-70** (state-driven, US-3). WHILE the PR's head commit in DevDigest differs from the stored one, the client results
  page shall show "PR head changed since this run" and keep all results and actions.
  Verify: test - same head -> no label; a new head -> the label, the same columns, Accept still works.
- **AC-71** (ubiquitous, US-4, US-5). The client results page shall link every finding and location to GitHub at the stored
  head commit of the run.
  Verify: test - the PR gets a new head -> the links still name the commit of the run.
- **AC-72** (event-driven, US-1, US-2). WHEN the agent picker or Configure run opens without agents named in the address,
  the client shall check the enabled agents, at most the first 8 in list order.
  Verify: test - 3 enabled and 1 disabled agent -> the 3 are checked; 9 enabled -> the first 8.
- **AC-73** (ubiquitous, US-4). The server shall title a location with the title of its most severe finding, among equals of
  the one with the highest confidence, then of the first agent in the order of the columns.
  Verify: test - WARNING 0.9, CRITICAL 0.6 and CRITICAL 0.8 at one location -> the title of the third.
- **AC-74** (event-driven, US-2). WHEN the user presses "Start new review" on the results page, the client shall open
  Configure run with the PR of the shown run chosen and its agents checked.
  Verify: test - a run with 1 of 3 agents -> that PR and only that agent; an agent deleted since then is left out.
- **AC-75** (ubiquitous, US-4, US-5). The server shall keep accepted and dismissed findings in their groups, locations and
  conclusions.
  Verify: test - dismiss the only finding of an agent at a location -> its conclusion stays `flagged`, the conflict stays.

**Added with the owner's second feedback**
- **AC-76** (ubiquitous, US-8). The client sidebar shall show the item "Multi-Agent Review" in the group GLOBAL, marked as
  current on Configure run and on the results page.
  Verify: test - open both screens -> the item has the current-page mark; no other item has it.
- **AC-77** (unwanted behavior, US-8). IF the runs of the repository cannot be loaded after the sidebar item was opened,
  THEN the client shall show the error state of `ui.md`, section 3, "Opening from the sidebar".
  Verify: test - the list request fails -> the error with Retry and "Start new review", no change to another page.
- **AC-78** (ubiquitous, US-8). The client results page shall offer the up to 10 newest multi-agent runs of the repository,
  as listed in `ui.md`, section 3, "Recent runs", each opening its results with one press.
  Verify: test - 12 runs on 2 PRs -> the 10 newest of both PRs, the shown one marked, a press opens another one.
- **AC-79** (ubiquitous, US-8). The Agent runs list of the PR page shall show, on every run that belongs to a multi-agent
  run, the link "View multi-agent run" to the results of that multi-agent run, as described in `ui.md`, section 9.
  Verify: test - one run with a parent and one without -> the link only on the first, leading to the right results.
- **AC-80** (ubiquitous, US-2, US-3, US-4, US-5). The client Configure run screen and results page shall follow the layout
  of `ui.md`, section 8.
  Verify: demonstration - Columns and Tabs next to the artboards `ma-cols` and `ma-tabs`, Configure run next to the
  owner's mockup -> the measures of section 8 hold, except the differences it names.
- **AC-81** (event-driven, US-3). WHEN an agent run of a multi-agent run is closed, by Stop run or by the deadline, the
  server shall store its log with the reason without waiting for the model.
  Verify: test - stop an agent whose model never answers, and let another reach the deadline -> `GET /runs/:id/trace`
  returns the log with the reason at once for both.

**Added by amendment 1**
- **AC-82** (state-driven, US-3). WHILE more than 4 agent runs of the PR are active, the Agent runs tab of the PR page
  shall show the live log of 4 of them, with the caption "Live log of {k} of {n} agents", as described in `ui.md`,
  section 9.
  Verify: test - 6 active runs -> 4 live connections and "Live log of 4 of 6 agents"; one of the shown runs ends -> the
  next one is connected; the statuses of all 6 keep refreshing; 4 active runs -> 4 connections and no caption.

### Traceability
| Goal | Story | Source | Criteria | Edge cases | NFR | `ui.md` |
|---|---|---|---|---|---|---|
| G-1 | US-1 | request 1; mockup `5f926aa9`; owner 4c, P-1; existing menu `RunReviewDropdown.tsx` | AC-1, AC-2, AC-3, AC-4, AC-5, AC-8, AC-9, AC-10, AC-11, AC-12, AC-72 | EC-1, EC-2, EC-3, EC-4, EC-6 | NFR-3 | section 1 |
| G-1 | US-2 | request 1; mockups `e62df6f2`, `fbeebf37` | AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-72, AC-74, AC-80 | EC-1, EC-2, EC-3, EC-4, EC-5, EC-6, EC-28 | NFR-1 | sections 2, 8 |
| G-2 | US-3 | requests 2, 3, 6, 7; expected result "one failure"; mockup `34fce876`; owner 4c, 5b, P-2, P-4, amendment 1 | AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-65, AC-67, AC-68, AC-69, AC-70, AC-80, AC-81, AC-82 | EC-7, EC-8, EC-9, EC-10, EC-11, EC-12, EC-13, EC-24, EC-27, EC-28, EC-29 | NFR-3, NFR-4, NFR-7 | sections 3, 6, 8, 9 |
| G-3 | US-4 | requests 4, 5; mockup `34fce876`; owner 1a, 2a, 3a, P-4 | AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-41, AC-42, AC-43, AC-44, AC-71, AC-73, AC-75, AC-80 | EC-14, EC-15, EC-16, EC-17, EC-18, EC-25, EC-26 | NFR-1 | sections 4, 8 |
| G-4 | US-5 | request 6; mockup `6df3c135`; owner 6a, P-4; existing `FindingCard.tsx` | AC-45, AC-46, AC-47, AC-48, AC-49, AC-50, AC-51, AC-71, AC-75, AC-80 | EC-19, EC-20 | NFR-5 | sections 5, 8 |
| G-5 | US-6 | request 7; expected results of the demo; owner P-4 | AC-31, AC-52, AC-53, AC-54, AC-55, AC-56, AC-57, AC-58, AC-59, AC-60, AC-69 | EC-9, EC-12, EC-21, EC-27, EC-29 | NFR-2 | sections 3, 6 |
| G-6 | US-7 | request "merge order", 8; owner 7a | AC-61, AC-62, AC-63, AC-64, AC-66 | EC-22, EC-23 | NFR-8 | - |
| G-7 | US-8 | owner's second feedback; design bundle; existing `RunHistory.tsx` | AC-13, AC-14, AC-76, AC-77, AC-78, AC-79 | EC-28, EC-30 | NFR-8 | sections 3, 9 |
| all | all | product rules: `ux-states-a11y`, root `CLAUDE.md` | - | - | NFR-5, NFR-6, NFR-7, NFR-8 | section 7 |

## Edge cases
| ID | Situation | Expected behaviour | Criterion | In the design |
|---|---|---|---|---|
| EC-1 | No agents exist, or none is enabled | None exist: the empty state with a link to Agents. None enabled: all listed as disabled, none checked | AC-1, AC-5, AC-6 | no |
| EC-2 | PR is merged or closed | The run is allowed; the existing note that it is informational is shown | AC-1, AC-6 | no |
| EC-3 | PR was never opened, or all its files are binary | Configure run loads its files first; without any patch the run is refused, because a review without a diff costs money and answers `approve`/100 (`server/INSIGHTS.md`). The seeded PR `acme/payments-api#482` therefore cannot be started | AC-7, AC-8, AC-17 | no |
| EC-4 | GitHub is unavailable while a PR is chosen | The server serves the stored files, as today; without stored files the PR has no diff | AC-7, AC-8 | no |
| EC-5 | No PR is chosen, but the button says "(4)" | The button is inactive | AC-6 | differs: drawn as active |
| EC-6 | An agent has never run, or its model changed | "—" for its estimate; the totals name how many agents have no history | AC-10, AC-12 | no |
| EC-7 | Double click on Run, or two tabs | One run starts, the other start gets 409 and a link to the running one | AC-19, AC-4 | no |
| EC-8 | The API key of one provider is missing | That agent fails with the reason; agents of other providers go on | AC-23 | no |
| EC-9 | An agent fails after its model was already paid | Its cost is unknown (the server stores none for failed runs today), so the total is marked as incomplete | AC-54 | no |
| EC-10 | The intent step fails | The agents run without an intent, as today; only the run log says so | AC-20 | no |
| EC-11 | A model never answers | The other columns are complete; the agent is `running` until the user stops it or, 10 minutes after the start of the run, becomes `failed`. Its log is stored at that moment; a late answer changes nothing | AC-24, AC-26, AC-67, AC-68, AC-81 | no |
| EC-12 | The API restarts during a run | The running agents become `failed`; finished ones keep their results. The log of an interrupted agent was only in memory and is lost, as today: its drawer says "No trace available yet." | AC-27, AC-31 | no |
| EC-13 | An unknown or foreign multi-agent run id in the address | 404; the page shows "This multi-agent run was not found" | AC-28 | no |
| EC-14 | One agent only, or only one agent has a result | No conflicts; the block says that a comparison needs at least two agents with a result | AC-39, AC-42 | no |
| EC-15 | Two agents flag the same lines for different reasons, with the same severity | One location with two groups, no conflict: both agents flagged the place, and both texts are visible | AC-35, AC-39 | differs: the mockup shows Security as "did not flag" on `ratelimit.ts:52`, although its column has a finding there |
| EC-16 | One agent reports the same problem twice at one place | Both findings are in one group; neither names another agent | AC-35, AC-44 | no |
| EC-17 | No agent found anything | Columns say "No findings."; the block says that no location was flagged | AC-28, AC-42 | no |
| EC-18 | An agent that was not chosen | It never appears in the comparison | AC-37 | differs: Architecture is in the block, but was not selected |
| EC-19 | Accept or Dismiss is pressed on the PR page at the same time | The results page shows the stored decision after its next refresh | AC-46 | no |
| EC-20 | The finding is deleted between showing it and pressing an action | 404; the page says that the finding no longer exists | AC-46, AC-47 | no |
| EC-21 | The measurement's second run finds a stored intent | The run log says "from cache", and so does the record; the ratio is not corrected for it | AC-59 | no |
| EC-22 | Reviews made before this feature | They belong to no multi-agent run and are not grouped afterwards; they still count for estimates | AC-9, AC-62, AC-64 | no |
| EC-23 | An agent run ingested from CI by worktree B | No parent, the name filled by B, not counted in estimates | AC-9, AC-62 | no |
| EC-24 | The shared preparation hangs, for example the intent model never answers | All agents stay `running` until the user stops them or 10 minutes after the start of the run, when all become `failed`; then a new start is accepted. A preparation that ends later starts no agent | AC-19, AC-21, AC-26, AC-67 | no |
| EC-25 | Two agents describe one problem in different languages, or only with synonyms | Two groups at one location; the wording is the only thing compared | AC-33, AC-35 | no |
| EC-26 | One finding spans a whole file | It joins all findings of that file into one location; the groups inside stay separate | AC-34, AC-35 | no |
| EC-27 | The PR got new commits after or during the run | The label "PR head changed since this run"; results, actions and links to the commit of the run stay. DevDigest notices a new commit when it syncs the PR list or refreshes the PR brief, not when a PR is opened (`server/src/modules/pulls/`). The commit of a run is never unknown: a PR is always stored with one (`server/src/db/schema/pulls.ts`) | AC-69, AC-70, AC-71 | no |
| EC-28 | All agent runs of a multi-agent run were deleted, or only the review of one | All: it leaves the lists of AC-13 and AC-78 and is not opened from the sidebar (AC-14), and its address says that the results were deleted. Only the review: the column stays with "Results were deleted." | AC-13, AC-14, AC-28, AC-38, AC-65, AC-78 | no |
| EC-29 | The clone cannot give the diff, and the PR got a push after the last sync of the PR list | The stored patches are reviewed, as today (`server/src/modules/reviews/diff-loader.ts`). Opening a PR renews them but not its head commit (`replaceDetail` in `server/src/modules/pulls/repository.ts`), so they can be newer than the commit of the run, and links can miss the lines. The run log says that stored patches were used; the PR list is synced before both runs of the measurement | AC-59, AC-69, AC-71 | no |
| EC-30 | The shown run is older than the 10 newest runs of the repository | The list shows the 10 newest and marks none; the older run is reached from the PR page or its address | AC-78, AC-79 | no |

## Non-functional requirements
- **NFR-1** (performance). On the development machine, `GET /multi-agent-runs/:id` answers within 1 s for a finished run
  of 8 agents with 50 findings each. The number is the owner's decision, 2026-12-22.
  Verify: test - a stored run of that size -> the time of the answer.
- **NFR-2** (cost). A multi-agent run of N agents makes the model requests of N ordinary reviews and at most one intent
  request, and no others. Source: AC-20, AC-41, AC-58.
  Verify: test - count the model requests of a run with 3 single-pass agents and no stored intent -> 4.
- **NFR-3** (limits). `POST /pulls/:id/multi-agent-run` accepts at most 10 requests per minute, the limit of
  `POST /pulls/:id/review` today (`server/src/modules/reviews/routes.ts`), and answers 429 above it.
  Verify: test - 11 requests in one minute with the rate limit on -> the last one gets 429.
- **NFR-4** (reliability). WHILE 8 agents of the shown run are running, Accept, Dismiss, View trace and the status updates of
  the results page complete within 2 s, or 5 s for a status (AC-29). The page keeps at most one live stream open, the one
  of the open drawer. The number is the owner's decision, 2026-12-22.
  Verify: demonstration - 8 running agents in a real browser, press Accept on a finished finding -> stored and shown
  within 2 s; no live stream without an open drawer, one with it.
- **NFR-5** (security and privacy). Agent names, PR titles, file paths, error texts and findings are shown as text or as
  the sanitised Markdown the finding card uses today. The server log lines this feature adds hold no key, prompt, diff or
  finding text. The existing copy of the run log in the server log, which names dropped findings, is not changed.
  Verify: test - a finding titled `<img src=x onerror=alert(1)>` -> shown literally; inspection - the lines of NFR-7
  hold ids, counts, statuses, durations and costs only.
- **NFR-6** (accessibility, WCAG 2.2 AA, `.claude/skills/ux-states-a11y/SKILL.md`), on every screen of `ui.md`, in light and
  dark theme:
  - text 4.5:1, icons and dots 3:1 (1.4.3, 1.4.11); the quietest text colour is `--text-secondary`; the agent colours of
    `ui.md`, section 8, are decoration next to the agent's name and never colour a text;
  - status, severity, conflict and decision are carried by a word, never by colour alone;
  - every control works from the keyboard with a visible focus (2.1.1, 2.4.7), and checkboxes have a target of at least
    24 x 24 CSS px (2.5.8);
  - the view switch, agent tabs and "Show only conflicts" have a name and expose their state (4.1.2);
  - the picker closes on Escape and returns the focus to its button (2.4.3);
  - a status change of an agent is announced without moving the focus (4.1.3);
  - the chevron of the finding card is a button that opens and folds the card, with a name and its expanded state (2.1.1,
    4.1.2), on the PR page too; the look of the card stays the same.
  Accepted deviations of reused components (owner's decisions, 2026-12-22): (1) white on the blue primary button is 3.7:1
  in the dark theme; (2) the trace drawer does not close on Escape or keep the focus; (3) weak contrast inside the finding
  card and the trace drawer: captions in `--text-muted`, and a decided card at 60 % opacity.
  Verify: demonstration - a keyboard-only pass and a contrast check of every screen in both themes, and the chevron on the
  PR page -> everything above holds, except the three deviations.
- **NFR-7** (logging). The server log has one line when a multi-agent run starts (id, PR id, agent count) and one when it is
  finished (id, count per status, duration, cost), next to the existing lines per agent.
  Verify: inspection - a run with one failing agent -> exactly these two lines for the parent.
- **NFR-8** (compatibility). The database change only adds; records from before it stay readable. `mcp`,
  `POST /pulls/:id/review` and the PR page work with runs of both kinds, and a multi-agent run's reviews appear in the
  PR page's Agent runs tab and in the PR's total cost like any other review.
  Verify: test - existing suites of `server`, `client` and `mcp` pass; after a multi-agent run its agent runs are in
  `GET /pulls/:id/runs`.

Considered, no requirement: quality of a model's text - this feature adds no new model output, the agents' prompts are not
changed; recovery of a run after a restart - the product marks interrupted runs as failed (AC-27); Windows - nothing here
depends on the platform.

## Inputs and provenance
### Feature data
| Data | Comes from | How it is obtained | Exists or new |
|---|---|---|---|
| Multi-agent run (parent) | `multi_agent_runs` | written at the start | table exists, unused: `server/src/db/schema/runs.ts` |
| Head commit of the run | `pull_requests.head_sha` at the start | copied to the multi-agent run | new; the PR's own value exists: `server/src/db/schema/pulls.ts` |
| Reference agent run -> parent | `agent_runs` | written at the start | new |
| Agent name at the start | `agent_runs` | copied from the agent | new |
| Status, error, duration, tokens, cost, score, grounding of an agent | `agent_runs` | deterministic, from the run | exists: `server/src/db/schema/runs.ts` |
| Verdict, summary, findings | `reviews`, `findings` | LLM, filtered by the grounding gate | exists: `server/src/db/schema/reviews.ts` |
| Dropped findings: title and reason | log of the run trace | deterministic | exists as text: `reviewer-core/src/review/run.ts` |
| Intent cost, for the measurement record only | stored intent of the PR, read right after the run; "from cache" from the run log | deterministic | exists: `PrIntentRecord` in `contracts/review-api.ts` |
| Estimates | `agent_runs` | deterministic (AC-9) | new |
| Groups, locations, conclusions, conflicts | findings and statuses of the run | deterministic (AC-33 to AC-40), not stored | new |
| Learning | the finding | the user's action | `memory` table exists, unused: `server/src/db/schema/knowledge.ts` |

### Module communication
| From -> to | What is sent | Contract | If the other side is down, slow or returns stale data |
|---|---|---|---|
| client -> server | the chosen agents | `POST /pulls/:id/multi-agent-run`, new | rejected: reason in place, selection kept (AC-4) |
| client -> server | request for one run, for the runs of a repository or of one PR, for estimates | three `GET` routes, new | load error with Retry; shown data stays during a refresh |
| client -> server | runs of the PR, with the reference to the multi-agent run | `GET /pulls/:id/runs`, one new field | as today |
| client -> server | live log, stored trace and stop of the agent run in the open drawer | `GET /runs/:id/events` (SSE), `GET /runs/:id/trace`, `POST /runs/:id/cancel`, all exist | the statuses of the page do not depend on the stream (AC-29) |
| client -> server | Accept, Dismiss / Learn / eval draft | exist / new action / exists (SPEC-04) | a failed action is reported and changes nothing |
| server -> reviewer-core -> LLM | one review per agent, in parallel | exists, unchanged | the agent run fails alone (AC-23), at the latest 10 minutes after the start of the run (AC-67) |
| server -> GitHub, clone | diff and intent sources, once per run | exists, unchanged | the stored patches are used, as today; without them `no_diff` |
| `mcp` -> server | one review | `POST /pulls/:id/review`, unchanged | as today |

```mermaid
sequenceDiagram
  participant C as client
  participant S as server
  participant R as reviewer-core
  participant L as LLM
  C->>S: POST /pulls/:id/multi-agent-run (agent_ids)
  S->>S: check agents, diff, running run
  S-->>C: 202 (multi-agent run id, agent runs)
  S->>L: intent, at most once
  L-->>S: intent or failure, the run goes on
  par each agent
    S->>R: review (shared diff and intent)
    R->>L: agent prompt
    L-->>R: answer or error
    R-->>S: findings after the grounding gate
  end
  S->>S: 10 minutes after the start, close what still runs
  loop until finished
    C->>S: GET /multi-agent-runs/:id
    S-->>C: columns, locations, totals
  end
```

### Contracts
Owner's decision 4c: the start is a separate route. This departs from the wording of the owner's requirement 2 ("through
`POST /pulls/:id/review` and run-executor"): that route keeps its shape and behaviour, and run-executor stays the
execution path of both. The route name is the one already written in `contracts/observability.ts`.

| Route | Request | Success | Errors |
|---|---|---|---|
| `POST /pulls/:id/multi-agent-run` | `agent_ids`: 1-8 different agent ids | 202: `id`, `pr_id`, `runs[]` (`run_id`, `agent_id`, `agent_name`) | 404 PR or agent; 409 `multi_run_in_progress` with the running `id`; 422 invalid body; 422 `no_diff`; 429 |
| `GET /multi-agent-runs/:id` | - | 200: `MultiAgentRun` | 404 |
| `GET /repos/:id/multi-agent-runs` | optional `pr_id`: only the runs of this PR | 200: up to 10 `MultiAgentRunSummary`, newest first; empty for a PR without runs or of another repository | 404 repository; 422 malformed id |
| `GET /agents/run-estimates` | - | 200: per agent `agent_id`, `duration_ms` or null, `cost_usd` or null, `runs_used` | - |
| `POST /findings/:id/learn` | - | 200: `finding`, `memoryId` | 404 |

One more field, additive: `RunSummary.multi_agent_run_id` in `contracts/trace.ts`, text or null; null for runs without a
parent. `RunSummary` is the answer of `GET /pulls/:id/runs`, and only the client's PR page reads it; `mcp` reads
`GET /runs/:id/result`, which does not change.

All routes are additive. `GET /pulls/:id/multi-agent`, named in the same comment, is not built: a run is read by its own id.
The multi-agent types in `contracts/observability.ts` have no caller today, so changing them breaks nobody:

| Type | Field | Type | Meaning |
|---|---|---|---|
| `MultiAgentRun` | `id`, `pr_id`, `pr_number`, `ran_at`, `agent_count` | as today | `agent_count` counts the remaining agent runs |
| | `status` | `running`, `finished` | new |
| | `head_sha` | text | new; the commit of AC-69, never null |
| | `head_changed` | boolean | new; the PR's head in DevDigest differs from `head_sha` now |
| | `total_duration_ms` | integer or null | AC-56; null until finished; was never null |
| | `total_cost_usd` | number or null | sum of the known agent costs, without the intent step; null when none is known |
| | `cost_complete` | boolean | new; false when the cost of any finished agent run is unknown |
| | `columns` | `AgentColumn[]` | in the order of `agent_ids` of the start, fixed from then on |
| | `locations` | `Location[]` | new; replaces `conflicts` |
| `MultiAgentRunSummary` | `id`, `pr_id`, `pr_number`, `ran_at`, `status`, `agent_count`, `total_duration_ms`, `total_cost_usd`, `cost_complete` | as above | new |
| `AgentColumn` | `status` | `running`, `done`, `failed`, `cancelled` | `cancelled` is new |
| | `phase` | `preparing`, `reviewing` or null | new; `preparing` during the shared preparation; null when the status is not `running`; known from the running process, not stored |
| | `agent_id`, `agent_name` | id or null; text or null | null id: the agent was deleted; name: AC-61 to AC-64 |
| | `error`, `grounding` | text or null | new |
| | `findings` | array or null | null: there is no result (not `done`, or the review was deleted) |
| `AgentColumnFinding` | `review_id`, `end_line`, `rationale`, `suggestion`, `confidence`, `accepted_at`, `dismissed_at` | as in `FindingRecord` | new here |
| | `learned` | boolean | new: a learning made from it exists |
| `Location` (was `Conflict`) | `file`, `start_line`, `end_line`, `title`, `is_conflict` | text, integers, text, boolean | AC-34, AC-39 |
| | `groups[]` | `finding_ids[]` | AC-35 |
| | `takes[]` | `run_id`, `agent_name`, `state` (`flagged`, `did_not_flag`, `no_result`, `running`), `severity` or null, `finding_ids[]` | one per column; no reason text |

Stored records (additive): `agent_runs` gets the reference to the parent and the agent name, both empty for older records;
`multi_agent_runs`, which no code has written so far, gets the head commit.
**This is the attribution worktree B reads and fills:** finding -> review -> agent run -> stored agent name,
`source` (`local` or `ci`) and parent (always empty for `ci`).

### Boundaries, ownership and merge order
| Area | Worktree A (this spec) | Worktree B (SPEC-06) |
|---|---|---|
| Own directories | `server/src/modules/multi-agent/` (new), `client/src/app/repos/[repoId]/multi-agent/` (new), `client/src/app/repos/[repoId]/pulls/[number]/`, `specs/2026-12-22-multi-agent-review/` | `server/src/modules/ci/`, `agent-runner/`, its own screens and spec |
| Existing server module it may change | `server/src/modules/reviews/`: parallel execution, deadline and closing for multi-agent runs, agent name, reference in `GET /pulls/:id/runs`, Learn | - |
| Shared contract it may change | `contracts/observability.ts`; in `contracts/trace.ts` only the field `RunSummary.multi_agent_run_id` | `contracts/eval-ci.ts` |
| Shared places both touch | `client/src/vendor/ui/nav.ts` (one item each), `server/src/modules/index.ts`, `server/src/db/schema/` with its generated migration, `client/src/lib/hooks/`, `client/messages/en/` | the same |

- With 4c, `RunRequest` in `contracts/platform.ts` needs no change, and neither does `contracts/review-api.ts`: nobody
  changes them in this pair of worktrees. This corrects the ownership list the owner saw with question 7.
- A contract is changed only by its owner in the table, and always in both copies, `server/src/vendor/shared` and
  `client/src/vendor/shared`. A change needed by the other worktree is requested from the owner.
- Merge order: A first, because B reads its attribution. After that merge B takes `main` and generates its own migration
  again on top of A's; migration files are never merged by hand.
- `client/src/vendor/ui/nav.ts` is vendored code of the do-not-touch list. Adding the sidebar item there, in the group
  GLOBAL that does not exist yet, is an allowed exception, as for SPEC-01, SPEC-02 and SPEC-04; nothing else in `client/src/vendor/ui/` changes.
- Navigation is checked separately after the merge of A, because both features touch it: the item of A leads to its screens
  and is marked as current there (AC-14, AC-76), and no other item changed. It is checked again after B: both items are there.
- Open dependency: the owner of worktree B has not confirmed this table or the attribution (Open questions).

Check commands, from the repository root:
| Command | What it shows |
|---|---|
| `node scripts/run-checks.mjs --base origin/main --it` | typecheck, lint and tests of the changed packages, with the database (needs Docker) |
| `node scripts/check-shared-sync.mjs` | both contract copies agree |
| `node .claude/skills/onion-architecture/scripts/check-layers.mjs` | no new layer violation in `server` |
| `cd server && pnpm db:migrate` | the new migration applies; not run at server start |
| `./scripts/e2e.sh` | the browser flows; again after the merge of B, for the navigation |

### Sources of this spec
- The owner's request: course assignment, worktree A, passed on by the main session, 2026-12-22.
- Mockups (images, all read): `5f926aa9` PR page with the picker; `e62df6f2` Configure run without a PR; `fbeebf37`
  Configure run with 4 of 5 agents; `34fce876` and `2ecff674` results, Columns (the same screen); `6df3c135` results,
  Tabs.
- HTML design: bundle "DevDigest Design (standalone) (5).html", screen `screen_multiagent.jsx`, artboards `ma-cols` and
  `ma-tabs`; agent colours from its `data.jsx`. Configure run is not in the bundle.
- Code: `server/src/modules/reviews/` (`run-executor.ts`, `service.ts`, `routes.ts`, `findings.ts`, `diff-loader.ts`,
  `intent-service.ts`, `repository/run.repo.ts`), `server/src/modules/pulls/service.ts`, `server/src/platform/run-bus.ts`,
  `server/src/db/schema/`, `server/src/vendor/shared/contracts/`, `reviewer-core/src/review/run.ts`,
  `reviewer-core/src/grounding.ts`, `mcp/src/api/client.ts`, `client/src/lib/hooks/reviews.ts`,
  `client/src/vendor/ui/nav.ts`, `client/messages/en/runs.json`, the PR page's `FindingCard`, `RunReviewDropdown`,
  `RunTraceDrawer`; from `upstream/lesson-7-lab/agent-runner` only `artifact.ts` and `run.ts`.
- Documents: SPEC-04 (`specs/2026-12-19-eval-pipeline/spec.md`), `INSIGHTS.md` of the root, `server` and `client`.
- The owner's decisions, 2026-12-22:
  - 1a grouping -> by code: same file, overlapping lines, similar titles; as recommended;
  - 2a disagreement -> the definition of the contract comment; the block lists every location, the switch leaves the
    conflicts; as recommended;
  - 3a "did not flag" -> without a reason; an agent without a result is "no result"; as recommended;
  - 4c start (option "в") -> a separate route `POST /pulls/:id/multi-agent-run`; `POST /pulls/:id/review` unchanged; not
    the recommendation, and a stated departure from the letter of requirement 2;
  - 5b (option "б") -> parallel only for multi-agent runs, ordinary reviews stay sequential; not the recommendation;
  - 6a Learn -> stored in memory, with an honest note that reviews do not use it yet; as recommended;
  - 7a attribution -> parent reference and agent name on the agent run; contract ownership as in Boundaries; as
    recommended, corrected for 4c.
- The owner's answers to the first draft, 2026-12-22 ("everything by default, P-1 yes, P-2 yes, P-3 later, P-4 yes"). As
  recommended:
  - Q-1 the picker replaces the whole Run Review menu (AC-1); Q-2 a start leads to the results page (AC-3); Q-3 all agents
    are listed, the enabled ones checked, disabled ones can be checked (AC-72, `ui.md` 1 and 2); Q-4 at most 8 agents, no
    queue (AC-15, AC-21);
  - Q-5 one multi-agent run per PR at a time (AC-19); Q-6 no run without a diff (AC-8, AC-17); Q-7 estimate = median of the
    last 5 runs with the same model (AC-9); Q-8 the total is the agents only, the intent cost next to it (AC-53, AC-55);
  - Q-9 similarity: 2 shared words and 50 % (AC-33); the main session tried the rule on 5 pairs of overlapping findings
    from different agents in the local database: 2 duplicates joined, 3 different problems kept apart (a small sample);
    Q-10 locations joined in a chain, title and order (AC-34, AC-40, AC-73);
  - Q-11 an own address per run, the last 10 on Configure run, "Configure run" with the same choice (AC-13, AC-32, AC-74);
    Q-12 a decision is for one finding and changes no comparison (AC-46, AC-75); Q-13 Learn stores the unedited text, in any
    state, only on the results page (AC-47); Q-14 accept or dismiss before an eval case (AC-51);
  - Q-15 differences from the mockup (`ui.md` 7); Q-16 no Reply to author; Q-17 status within 5 s, the log in View trace, no
    toast for a failed agent (AC-29, AC-30, AC-31); Q-18 results deleted on the PR page (AC-65, EC-28);
  - Q-19 the measurement is `measurement.md` in this folder, written by the main session (AC-59); Q-20 1 s and 2 s (NFR-1,
    NFR-4); Q-21 two accepted deviations of the UI kit (NFR-6);
  - P-1 total time and cost also in the picker (AC-11, AC-12) -> taken; P-2 a deadline of 10 minutes per agent (AC-67,
    AC-68) -> taken; P-3 "Stop all" -> later (Non-goals); P-4 the head commit of the run (AC-69 to AC-71) -> taken.
- The owner's feedback on the draft, 2026-12-22: the logs of every agent can be read on the results page, in the drawer the
  PR page already has, implemented simply -> AC-31, `ui.md` 6, Non-goals. To keep the drawer unchanged, Q-17 is narrowed:
  its own toast may appear while it is open on the failing agent (AC-30).
- The owner's second feedback, 2026-12-22. Where it differs from an earlier decision above, this one holds:
  - simpler: one deadline of 10 minutes from the start of the run, preparation included (AC-67, narrows P-2); total time =
    the longest agent (AC-56); the intent cost only in the measurement record, the total labelled "agents only" (AC-55,
    AC-59, replaces Q-8); Learn without a guarantee for simultaneous requests (AC-48); `FindingCard` reused with an
    optional Learn action (and, by amendment 1, a keyboard chevron), `RunTraceDrawer` unchanged (`ui.md` 5 and 6); closing an agent run is one behaviour (AC-81);
  - return to results: the sidebar opens the newest run (AC-14), recent runs on the results page (AC-78), one list route
    for the repository (Contracts), one start button "Start new review" (AC-74), link from the PR page (AC-79). This
    widens 7a by one field of `contracts/trace.ts`;
  - look: the layout of the HTML design (AC-80, `ui.md` 8); an earlier decision wins over the design.

### Amendments
| No. | Date | What changed | IDs | Why and whose decision |
|---|---|---|---|---|
| 1 | 2026-12-22 | `phase` of a running agent; the finding card's chevron as a button and a third accepted deviation; at most 4 live logs on the PR page; wording: column order and unknown cost of finished agents | changed: AC-28, AC-54, NFR-6, contract `AgentColumn.phase`, `columns`, `cost_complete`, `ui.md` 3, 5, 9; new: AC-82 | gaps found by the `implementation-planner`; the owner's decision, passed on by the main session. The two wording fixes remove contradictions found while amending |

## Untrusted inputs
| Input | Why it is untrusted | How it is handled |
|---|---|---|
| Findings, summary, verdict | written by a model that read the PR's text | data only: shown as text or sanitised Markdown, compared by code, never executed or sent to a model by this feature |
| Titles used for grouping | the same; a PR author can influence them | compared as plain word sets; the worst case is a wrong group, and every original stays visible (AC-36) |
| Learning | model text the user chose to keep | stored with its source and sent to no model (AC-50). A later feature that puts it into a prompt must treat it as untrusted, although `reviewer-core/src/prompt.ts` calls memory trusted |
| PR title, file paths, diff | written by the PR's author | diff and title reach the model exactly as in an ordinary review; on screen they are text |
| Error texts of providers | written by an external service | shown as text in the column, never as markup (NFR-5) |
| `agent_ids`, ids in addresses | any local client; the API has no login and listens on loopback | validated: count, uniqueness, form, same workspace (AC-16, AC-18) |

## Open questions
- No question to the owner is open. One dependency is: the owner of worktree B has to confirm the attribution, the ownership
  table with its new field in `contracts/trace.ts`, and the merge order (Boundaries, AC-61, AC-62). Until then a
  change on their side can change these criteria.
