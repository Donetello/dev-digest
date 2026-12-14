# UI contract: Onboarding Tour

Requirements: [spec.md](spec.md) (SPEC-02). Sections 1-4 are binding, each through the criterion named in it. Section 5 only
explains. `{...}` is a value. Numbers have thousands separators (`12,450`).

## 1. Page and its states (AC-3)
Source: both screenshots; artboards `tour` and `e-tour` (`screen_tour_context.jsx`). Address `/repos/{repoId}/onboarding-tour`.

```
Breadcrumb: {owner/name} > Onboarding Tour
+-----------------------+------------------------------------------------------------------+
| ON THIS PAGE          | Onboarding for payments-api          [Regenerate] [Share link]   |
| | Architecture overview Generated from index of 5,000 files  [Copy as Markdown]          |
|                       |  · last refreshed 2h ago                                         |
|                       | Last generation: 1 model call · 4,310 tokens · $0.0013           |
|   Critical paths      | (notices of section 3)                                           |
|   How to run locally  | +--------------------------------------------------------------+ |
|   Guided reading path | | [icon] Architecture overview                             [^] | |
|   First tasks         | |  ...                                                         | |
|                       | +--------------------------------------------------------------+ |
|                       | (four more cards)                                                |
+-----------------------+------------------------------------------------------------------+
```

**Sidebar.** Item "Onboarding Tour" with the boxes icon in the group WORKSPACE, between "Pull Requests" and "Project Context".

**Header**
- Title "Onboarding for {name}": the name without the owner, monospaced, in the blue text colour.
- Line under it: "Generated from index of {indexed} files · last refreshed {age} ago"; when the import graph was not used, "Generated from
  {files in the tree} files · last refreshed {age} ago". Age as elsewhere in the product (`5m`, `2h`, `3d`; "just now" below a minute).
- Button "Regenerate" with the refresh icon; while a generation runs "Regenerating…". Button "Share link" with the link icon; after a press "Link copied. It opens
  only on this computer." stands beside it for 4 seconds.
- Button "Copy as Markdown" with the copy icon, also while a generation runs; after a press "Markdown copied." stands beside it for 4 seconds.
- When a copy is refused, "Could not copy." stands beside the pressed button for 4 seconds instead.
- Usage line under the line about files, from `last_generation`. Tokens are the sum of input and output; the cost has 4 decimals, as in the list of agent runs.

  | Usage line: situation | Text |
  |---|---|
  | one request, tokens and cost known | "Last generation: 1 model call · 4,310 tokens · $0.0013" |
  | one request, price unknown | "Last generation: 1 model call · 4,310 tokens · cost unknown" |
  | one request, no usage reported (timeout, failed request) | "Last generation: 1 model call · tokens unknown · cost unknown" |
  | one request to a free model | "Last generation: 1 model call · 4,310 tokens · $0.0000" |
  | no request (skeleton `no_index` or `no_key`, `internal` before the request) | "Last generation: no model call" |

- Regenerate that cannot be pressed (running, no clone) keeps the keyboard focus.

**Contents "ON THIS PAGE"**
- The five names of the cards as links, in the order of the cards. They stay visible while the page scrolls.
- The part that is being read is marked by a bar and bold text, and as current for a screen reader.
- A press scrolls to the card, opens it when it is closed, and puts `#architecture-overview`, `#critical-paths`, `#how-to-run-locally`,
  `#guided-reading-path` or `#first-tasks` into the address. An address with such an ending opens at that card.
- Below a page width of 900 px the contents stand above the cards.

**States**
| State | What is shown |
|---|---|
| Loading | placeholders in the shape of the header and of the cards |
| Page failed to load | "Couldn’t load the onboarding tour" with Retry |
| Cloned, no tour yet | icon, "Generate onboarding tour" / "DevDigest reads the repository and writes a guided tour: architecture, critical paths, how to run, a reading order, and first tasks. It takes 30–60 seconds and one model call." and the button "Generate onboarding tour" |
| First generation runs | "Generating the onboarding tour…" / "This usually takes 30–60 seconds. You can leave this page." with a moving indicator, no button |
| Generation runs, a tour exists | the tour stays readable, Regenerate reads "Regenerating…" |
| First generation broke (`internal`) | the state "Cloned, no tour yet" with the notice `internal` of section 3 above it |
| No clone, cloning | "The repository is still being cloned" / "The tour can be generated as soon as cloning finishes." without a button; changes by itself within 5 s after cloning ends |
| No clone, cloning failed | "Cloning failed" / "DevDigest has no local copy of {owner/name}. Check the repository address and your GitHub token, then try again." and the button "Clone again" |
| No clone, a tour exists | the tour, with the title, text and button of the two rows above as a notice; Regenerate cannot be pressed |
| Unknown repository | the product's usual "No repo selected" |

## 2. The five cards (AC-4)
Source: both screenshots, `TOUR` and `TourSection` in `screen_tour_context.jsx`. Each card has an icon, a title and an arrow; a press on the header closes
or opens it. All are open at first. The header is a button that tells a screen reader whether the card is open.

**Architecture overview** (boxes icon)
- Overview text of the model: paragraphs, bold and inline code; inline code that is the path of an existing file is a link, a folder is not. In a skeleton this text is absent.
- "Stack:" and the entries of the stack, separated by commas. Absent when nothing was recognised.
- Diagram: boxes of folders and, in another border style, boxes of services, with arrows. Readable in both themes. For a screen reader its content
  is also there as text, one line per arrow: "{from} imports {to}", "{from} depends on {to}", and the boxes without arrows. A diagram wider than the card scrolls inside it.

**Critical paths** (activity icon)
- One row per file: file icon, full path (monospaced, a link), "— {why}", button "Open".
- Without rows: "No entry points were recognised."

**How to run locally** (command icon)
- One numbered row per command: the command in monospaced text, its comment after "# " in the secondary text colour, a copy button. After a copy the button shows
  a check mark for 2 seconds and "Copied" is announced.
- Line under the rows: "These commands run code of this repository. Read them before you run them."
- Without commands: "No run commands found in the root of the repository." and, when there is one, the link "Open {README path}".

**Guided reading path** (checklist icon)
- Numbered rows: number in a circle, full path (a link), under it the explanation in the secondary text colour.
- Without rows: "No files to suggest."

**First tasks** (target icon)
- Up to three boxes side by side, one below the other on a narrow page: title, scope (`path` or `path:line`, monospaced, a link when the file exists),
  badge "Low complexity" or "Medium complexity". A skeleton has no badge.
- Without tasks: "No obvious first task was found."

## 3. Notices (AC-5)
They stand between the header and the cards, in this order, each with an icon and text, never only a colour. Several can be there at once.

| Situation | Text | Action |
|---|---|---|
| Repository without a clone, a tour exists | the texts of section 1 | "Clone again" when cloning failed |
| `last_failure` present | "The last regeneration failed {age} ago: {reason text} You see the previous tour." | - |
| `last_failure` present, no tour | "The last generation failed {age} ago: {reason text}" | - |
| Skeleton | badge "Facts only" and "This tour has no explanations: {reason text}" | by reason, see below |
| Tour outdated | "The code changed since this tour was generated. Regenerate to update it." | - |
| Fewer files indexed than exist (F-4), basis `import_graph` | "Based on {indexed} of {total} files. The critical paths, the reading path and the diagram may miss the rest." | - |
| Basis `file_names` | "The import graph is not available for {language}. Critical paths and the reading path follow file names, not imports." Without a main language: "… not available for this repository. …" | - |

| Reason | Reason text | Action on a skeleton |
|---|---|---|
| `no_index` | "The code index is not ready, so the model was not called. Resync the index, then regenerate." | "Resync index" |
| `no_key` | "There is no API key for the chosen model." | link "Open Settings" |
| `model_error` | "The model request failed." | - |
| `timeout` | "The model did not answer in 90 seconds." | - |
| `invalid_output` | "The model gave an answer that could not be used." | - |
| `internal` | "DevDigest could not collect the facts." | - |

"Resync index": while it runs "Resyncing…"; at the end "The index is updated. Regenerate the tour."; not finished after 120 seconds "The resync is taking longer than
expected. Try again in a moment."

## 4. Copy as Markdown (AC-48, AC-49)
The document has the parts below in this order, separated by one empty line, with `\n` as the line ending and one at the end. Texts of the page in
quotes are the same here. `{...}` is written by the rule named after it.

| Part | Form |
|---|---|
| Title | `# Onboarding for {owner/name: C}` |
| Origin | `Generated by DevDigest from commit {first 7 characters} on {YYYY-MM-DD, UTC}.` |
| Notices, only those of section 3 that apply now, in the order of section 3: skeleton, outdated, coverage, basis | one line each: `> {text}`, for a skeleton `> **Facts only.** {text}`, with an empty line between two notices |
| Architecture overview | `## Architecture overview`; the overview by rule T, when there is one; `Stack: {entries: T, separated by ", "}`, when there are any; the diagram by rule L, when there is one |
| Critical paths | `## Critical paths`; per file `- {path: C} — {why: T}` |
| How to run locally | `## How to run locally`; one code block that starts with three backticks and `sh`, one command per line, a comment after two spaces and `# `; then the line "These commands run code of this repository. Read them before you run them." |
| Guided reading path | `## Guided reading path`; per file `{number}. {path: C} — {why: T}` |
| First tasks | `## First tasks`; per task `- {title: T} ({scope: C}, {Low or Medium} complexity)`, without a complexity `- {title: T} ({scope: C})` |

A card without rows has its text of section 2 instead of the list. `last_failure`, the usage line and the state of the clone are not in the document.

**Rule T, text of the model or the repository.** Line breaks and control characters become one space; only in the overview an empty line starts a new
paragraph, and bold text and inline code stay (inline code by rule C). Every run of characters without spaces that contains `://` or `@`, or starts with `www.`, is
written by rule C. Before each other `\`, backtick, `*`, `_`, `[`, `]`, `<`, `>`, `#`, `|`, `~` and `&` stands a `\`. At the start of a text or a paragraph a `\` also
stands before `-`, `+` or `=`, and before the `.` or `)` that follows leading digits.

**Rule C, code: paths, scopes, names.** Line breaks and control characters become one space. The text stands between two equal rows of backticks, one longer than the
longest row inside it; when it starts or ends with a backtick, with one space inside each end.

**Rule L, diagram.** A code block that starts with three backticks and `mermaid`, then `flowchart LR`, the boxes, the arrows; each line after the first has two
spaces in front. Boxes are `n1`, `n2`… in the order of the diagram: an area `n1["{label}"]`, a service `n2[("{label}")]`. Imports are `n1 --> n2`, `depends_on` is
`n1 -.-> n2`. In a label every character except letters, digits, space and `. _ - / ( )` becomes `_`.

**Example**, a full tour of `acme/payments-api` with an incomplete index:

~~~markdown
# Onboarding for `acme/payments-api`

Generated by DevDigest from commit 807353b on 2026-12-14.

> Based on 5,000 of 12,450 files. The critical paths, the reading path and the diagram may miss the rest.

## Architecture overview

**payments-api** is a Node service. Requests enter through `src/server.ts`.

Stack: JavaScript/TypeScript, pnpm, Fastify, redis

```mermaid
flowchart LR
  n1["src/api"]
  n2["src/lib"]
  n3[("redis")]
  n1 --> n2
```

## Critical paths

- `src/server.ts` — Starts the application
- `src/api/auth.ts` — Declares 3 routes

## How to run locally

```sh
pnpm install
cp .env.example .env  # set API_KEY
docker compose up -d redis
pnpm dev
```

These commands run code of this repository. Read them before you run them.

## Guided reading path

1. `src/server.ts` — See the whole request in one file
2. `src/lib/redis.ts` — Imported by 23 files

## First tasks

- Add tests for the rate limiter (`src/lib/limit.ts`, Medium complexity)
- Resolve the TODO in auth.ts (`src/api/auth.ts:42`, Low complexity)
~~~

## 5. Where the design is knowingly not followed
Explains only, no criterion.

- "Generated from index of 12,450 files": the index holds at most 5,000 files, so the line shows the real number and section 3 the rest.
- The diagram shows folders and services found in the code, not a free drawing with "client" and "middleware".
- Card Architecture overview has the extra line "Stack:", because a skeleton has no other text there.
- `pnpm dev # http://localhost:3000`: the address is not known from the files, so the comment is left out.
- "Takes 30–60s and ~5,000 tokens" in the empty state became "30–60 seconds and one model call": the number of tokens depends on the repository.
- All quiet texts use the secondary text colour, and the complexity badge has its word in a normal text colour with a coloured dot: the muted colour, and the orange and green in the
  light theme, do not reach the contrast of NFR-5.
- The usage line and "Copy as Markdown" are added: accepted proposals P-1 and P-2.
- The line about running code of the repository is added: the commands start scripts written by strangers.
