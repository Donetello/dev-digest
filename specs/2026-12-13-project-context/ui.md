# UI contract: Project Context

Requirements: [spec.md](spec.md) (SPEC-01). Sections 1-5 are binding, each through the criterion named in it. Section 6
only explains. `{...}` is a value. Token numbers in sections 1-4: below 1,000 as they are, from 1,000 as `1.2K` or `4K`.
In section 5 they are written in full (`1200`), as the trace does today.

## 1. Project Context page (AC-5)
Source: artboards `context` and `e-context` (`screen_tour_context.jsx`). Address `/repos/{repoId}/context?path={path}`.

```
Breadcrumb: {owner/name} > Project Context
+----------------------------+--------------------------------------------------------+
| PROJECT CONTEXT [Re-index] | specs/public-api.md  [specs]   Used by 3 agents  ≈ 210 |
| specs/ · docs/ · insights/ |--------------------------------------------------------|
| [Filter documents…       ] |                                                        |
| public-api.md   specs  210 |  # Public API                                          |
|   specs/                   |  formatted text of the selected document               |
| architecture.md docs   1.2K|                                                        |
|   docs/                    |                                                        |
|----------------------------|                                                        |
| Indexed: 12 files          |                                                        |
|  · 3.4K tokens total       |                                                        |
| at commit 807353b          |                                                        |
+----------------------------+--------------------------------------------------------+
```

**Sidebar.** Item "Project Context" with the folder icon in the group WORKSPACE, below "Pull Requests".

**Left column**
- Heading "PROJECT CONTEXT", below it `specs/ · docs/ · insights/`.
- Button "Re-index". While a sync runs it reads "Re-indexing…" and cannot be pressed.
- Field with the placeholder "Filter documents…".
- One row per document: file name, its folder, a label `specs`, `docs` or `insights` in words, its tokens. The selected row is marked
  by more than colour. A row in state `too_large` has the label "too large", in state `unreadable` the label "unreadable";
  both show "—" instead of tokens.
- Footer: "Indexed: {n} files · {tokens} tokens total" and "at commit {first 7 characters}".

**Right side**
- Header: full path, folder label, "Used by {n} agents" ("Used by 1 agent", "Not used by any agent"), "≈ {tokens} tokens".
- Below it the formatted text. No Edit, no Save, no COVERAGE.
- Without `?path=` the first document of the list is shown.

**States**
| State | What is shown |
|---|---|
| Loading | placeholders in the shape of the rows and of the text |
| No documents | "No documents found" / "Add markdown files to specs/, docs/ or insights/ at the root of the repository, commit them, then Re-index." and a Re-index button |
| Not cloned | "The repository is not cloned yet" / "Documents appear here as soon as cloning finishes." |
| Filter matches nothing | "No documents match “{query}”." and the button "Clear filter" |
| List failed | "Couldn’t load documents" with Retry |
| One document failed | "Couldn’t load this document" with Retry on the right side; the list stays |
| Document gone | "This document is no longer in the repository." on the right side |
| Too large | "This document is larger than 256 KB and cannot be attached or shown." on the right side |
| Unreadable | "This document cannot be read as text." on the right side |
| Empty file | "This document is empty." on the right side; 0 tokens |
| Sync running | the list stays and can be used |
| Sync not finished in 120 s | "Re-indexing is taking longer than expected. The list may be out of date." above the list |
| Unknown repository | the product's usual "No repo selected" |

## 2. Agent editor, tab Context (AC-20)
Source: artboard `agent-context` (`ProjectContextList` in `context_docs.jsx`). The tab "Context" stands after "Skills"; address `?tab=context`.

```
Project context  [2 of 12 attached]                       [Filter documents…]
Documents of acme/payments-api. Order matters — earlier docs appear earlier in the
assembled ## Project context block. Toggle to attach.
[=] [x] security-baseline.md  specs/        [up][down] [specs]  180  [Preview]
[=] [x] old-rules.md          specs/        [up][down] [missing]  —
    [ ] architecture.md       docs/                    [docs]   1.2K [Preview]
From skills
    public-api.md             specs/   via api-contract [specs]  210 [Preview]
-------------------------------------------------------------------------------
≈ 390 tokens total                Injected as an untrusted block (## Project context)
                                  into every run.
```

- Title "Project context", badge "{n} of {m} attached": n is the agent's own attached documents, m the documents in the list.
- The line under the title names the repository: "Documents of {owner/name}."
- Attached documents come first in prompt order, then the others in the order of the list.
- A row: drag handle (attached only), checkbox, file name, folder, buttons ↑ and ↓ (attached only), folder label, tokens, "Preview".
  Text of rows that are not attached is not dimmed.
- A missing document: label "missing", "—" for tokens, no Preview. A document that is now too large or unreadable: that label. All
  three can be unchecked. A document that is too large or unreadable and not attached has a disabled checkbox.
- "From skills": documents that come from skills switched on for this agent and are not attached to the agent itself, with
  "via {skill}" (several names separated by commas). They have no checkbox and cannot be moved. Without such documents the
  block is absent.
- Footer: "≈ {tokens} tokens total"; above 4,000 the number is red and has the badge "over 4K soft cap" with a warning icon.
- Footer, right: "Injected as an untrusted block (## Project context) into every run."
- Hint under the total, strategy map-reduce: "This agent sends one request per changed file. These documents are sent with each of them."
- Hint under the total, strategy auto: "On PRs with more than 400 changed lines in several files this agent sends one request per
  changed file. These documents are sent with each of them."

**States**
| State | What is shown |
|---|---|
| Loading | placeholders in the shape of the rows |
| Load failed | "Couldn’t load documents" with Retry |
| No documents in the repository | the texts of "No documents" of section 1; attached but missing documents and "From skills" stay visible |
| Not cloned | the texts of "Not cloned" of section 1 |
| Filter matches nothing | "No documents match “{query}”." and "Clear filter"; the total does not change |
| Nothing attached | all rows unchecked, "0 of {m} attached", "≈ 0 tokens total" |
| No repository connected | "No repository connected" / "Add a repository to attach its documents." and the button "Add repository" |
| Saving failed | the previous set and the toast "Could not save the attached documents." |

## 3. Skill page, tab Context (AC-21)
Source: artboard `skill-context` (`SkillContextSection`). The tab "Context" stands after "Config"; address `?tab=context`.

- Title "Project context to use", badge "{n} attached", the same filter.
- Under the title: "Documents of {owner/name}. Any agent using this skill inherits these documents."
- The same rows as in section 2, without "From skills".
- Footer: "≈ {tokens} tokens total" with the same warning above 4,000; no strategy hint.
- The states of section 2.

## 4. Document preview in the Context tabs (AC-22)
Source: `DocPreviewDrawer` in `context_docs.jsx`. A panel on the right side over the page.

- Header: full path, folder label, "Used by {n} agents" as in section 1, "≈ {tokens} tokens".
- Button "Attach"; on an attached document "Attached" with a check mark, a press detaches it. The same effect as the checkbox of the row.
- A document from "From skills" has, instead of the button, the text "Attached through {skill}".
- Below: the formatted text, read-only.
- While loading, placeholders; on failure "Couldn’t load this document" with Retry.
- Closes with its close button, a click outside and Escape. After closing, the focus is on the button that opened it.

## 5. Run trace (AC-52, AC-55)
Source: artboards `trace-hist`, `trace-prompt` (`screen_trace.jsx`). Everything else in the trace stays as it is.

- Configuration, "Specs read": the paths of the included documents in prompt order; "none" when there are none.
- Prompt assembly: the block "Project context — attached specs (untrusted)" in its present place, with its token number, copy, expand and
  fullscreen with search, as every block has today. The block is absent when the run had no documents.
- List of documents in that block, between its header and its text, only while the block is expanded:
  ```
  [#] Project context — attached specs (untrusted)        ≈1430 tokens  [copy] [fullscreen]  collapse
      specs/security-baseline.md                                                  ≈180 tokens
      docs/architecture.md                                                       ≈1200 tokens
      ---------------------------------------------------------------------------------------
      (text of the block)
  ```
  - One row per included document in prompt order: full path on the left, "≈{tokens} tokens" on the right. A long path wraps, it is not cut.
  - With one document the list has one row. A document that came from a skill looks like any other.
  - Skipped documents are not in the list; they are in the Live log.
  - The rows are plain text, not links. The name of the list for a screen reader is "Documents in this block".
  - Copy and fullscreen contain only the text of the block, without the list.
  - A trace that has the block but no data for the list shows the block without the list.
  - The sum of the rows can be a little smaller than the number in the header: the header also counts headings and delimiters.
- Live log, one line per run:
  - "Project context: {n} of {m} documents loaded — {path}, {path} (≈{tokens} tokens)"
  - with skipped ones, at the end: "; skipped: {path} ({reason}), {path} ({reason})"
  - reasons: `missing`, `too large`, `unreadable`, `empty`, `repository not cloned`
  - nothing attached: "Project context: none attached"

## 6. Differences from the design (explains, no criterion)
| Design | Here | Why |
|---|---|---|
| N6 manages files in `.devdigest/specs/`: New file, New folder, Upload, Edit | view-only catalogue of `specs/`, `docs/`, `insights/` | the owner's rule and choice of folders |
| COVERAGE ring | left out; "Used by {n} agents" stays | the owner |
| "1,240 chunks" | "{tokens} tokens total" | the owner |
| "last 5m ago" | "at commit {id}" | the owner: the time of the last sync is not stored |
| N6 has no filter | filter as in the tabs | the request is about finding documents |
| Empty state "No spec files yet ... Add a spec file", and the present text in `client/messages/en/context.json` with `.devdigest/specs/` | "No documents found" | the folders are different, files are not added here |
| Agent total counts own documents only | also documents from skills, listed as "From skills" | the owner: the total is what a run adds |
| Skill tab has no total | has one | the request: tokens are counted where documents are attached |
| "Serializes as" block in the skill tab | left out | the owner: the prompt gets the full text, not this list of paths |
| One empty state for "no documents" and "no match" | two | different next steps |
| Repository is not named in the tabs | it is | sets are separate for each repository |
| Dragging only | also ↑ and ↓ | the owner: dragging alone cannot be done from a keyboard |
| The opened project-context block shows only its text | a list "path - tokens" above the text | the owner took the proposal |
| Muted grey text, dimmed rows | the quietest text colour that reaches 4.5:1 | NFR-5 |
| Project-context block drawn before the repo skeleton | keeps its present place after it | that is the order in the prompt |
