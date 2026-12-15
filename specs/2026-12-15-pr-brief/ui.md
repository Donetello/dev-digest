# UI contract: PR Brief

Requirements: [spec.md](spec.md) (SPEC-03). Sections 1-4 are binding, each through the criterion named in it. Section 5 only explains. `{...}` is a value.

## 1. The block and its states (AC-1)
Source: artboards `pr-overview` and `pr-brief-empty` (`screen_pr_detail.jsx`: `BriefCard`, `BriefEmpty`, `BriefSkeleton`). Place: the Overview tab of a pull request, above the existing cards, over the full width.

```
Overview
+------------------------------------------------------------------------------+
| [file] PR BRIEF                     Generated 2h ago   [Regenerate]           |
| (notices of section 3)                                                        |
| {summary}                                                                     |
| ---------------------------------------------------------------------------- |
| [triangle] RISK AREAS                                                         |
| [ [shield] High · Auth surface touched          | v ]  [ [boxes] Medium ... ] |
| [ src/middleware/ratelimit.ts                   |   ]                         |
| ---------------------------------------------------------------------------- |
| [list] REVIEW FOCUS - READ THESE FIRST  (4)                                   |
|  1. src/config.ts:12 — live key committed in plaintext                        |
|  2. src/api/users.ts — called by 14 places, changed most                      |
| Based on Intent, Blast radius, 25 files, 3 findings · {model} · {tokens} · $  |
+------------------------------------------------------------------------------+
+---------------------------------+  +----------------------------------------+
| Intent (as today)               |  | Description (as today)                 |
+---------------------------------+  +----------------------------------------+
+------------------------------------------------------------------------------+
| Blast radius (as today)                                                       |
+------------------------------------------------------------------------------+
```

- Title of the block: "PR Brief" with the file icon.
- "Generated {age} ago": age as elsewhere in the product (`5m`, `2h`, `3d`), "Generated just now" below a minute.
- Button "Regenerate" with the refresh icon; while a generation runs "Regenerating…".

| State | What is shown |
|---|---|
| Loading the stored brief | a placeholder in the shape of the block; no flash of the empty state |
| Stored brief failed to load | "Couldn't load the brief for this pull request." with Retry; the other cards stay |
| No brief | file icon, "No brief yet" / "Generate a Why+Risk brief for this PR." and the button "Generate brief" with the file icon, in the normal (not the blue) button style |
| First generation runs | a placeholder in the shape of summary, risks and list, with the text "Generating the brief… You can leave this page."; no button |
| Generation runs, a brief exists | the brief stays readable, the button reads "Regenerating…" and cannot be pressed, but keeps the keyboard focus |
| Generation failed, no brief | the state "No brief" with the notice of section 3 above its text |
| Generation failed, a brief exists | the brief with the notice of section 3 above the summary |

For a screen reader "Generating the brief…" is announced at the start, "The brief is ready." or "The brief could not be generated." at the end.

## 2. The brief (AC-2)
Source: `RiskPillRow`, `ReviewFocusBlock` and the summary text of the verdict banner.

**Summary**
- The text of the brief in the normal text size, without a heading, verdict or score.

**Risk areas** (warning triangle icon)
- One box per risk, side by side, wrapping to the next line; below 480 px one under the other.
- A box has two controls. The left one: icon of the kind, the severity as a word ("High", "Medium", "Low"), "·", the title, and under it the first file in monospaced blue text; a press opens that file. The right one: an arrow with the name
  "Why this is a risk: {title}"; a press opens the explanation under the row of boxes, a second press closes it. Only one explanation is open at a time.
- The explanation panel: the text, and under it all files of the risk as controls that open their file.
- Icons: `security` shield, `db_migration` database, `breaking_api` octagon, `perf` lightning, `deps` boxes, `other` warning triangle. The colour of the icon follows the severity; the word says the same.
- Without risks: "No notable risks flagged."

**Review focus** (checklist icon)
- Title "Review focus — read these first" with the number of items.
- A numbered list. One row is one control: path, or `{path}:{line}` when the item has a line, in monospaced blue text, then "— {reason}" in the secondary text colour. Its name for a screen reader is "Open {path} in Files changed", with the line when there is one.
- A long path wraps and is never cut.

**Source line** (AC-52)
- The last line of the block, in the secondary text colour: "Based on {facts} · {model} · {tokens} · {cost}". It is about the brief on the screen, not about a failed attempt after it.
- Tokens are the sum of input and output of the brief request, with thousands separators; the cost has 4 decimals, as in the list of agent runs. The Intent step is not in these numbers: it has its own record.

  | Source line: situation | Text |
  |---|---|
  | Intent and findings used, usage known | "Based on Intent, Blast radius, 25 files, 3 findings · deepseek/deepseek-v4-flash · 4,310 tokens · $0.0011" |
  | no Intent (gap `no_intent`) | "Based on Blast radius, 25 files, 3 findings · …" |
  | no findings given | "Based on Intent, Blast radius, 25 files, no findings · …" |
  | one file, one finding | "… 1 file, 1 finding · …" |
  | no tokens reported | "… · tokens unknown · cost unknown" |
  | price unknown | "… · 4,310 tokens · cost unknown" |
  | a free model | "… · 4,310 tokens · $0.0000" |

## 3. Notices (AC-3)
Between the header of the block and the summary (without a brief: above the text of the empty state), in this order, each with an icon and text, never only a colour. Several can be there at once.

| Situation | Text | Action |
|---|---|---|
| `last_failure`, a brief exists | "The last regeneration failed {age} ago: {reason text} You see the previous brief." | by reason, see below |
| `last_failure`, no brief | "The last generation failed {age} ago: {reason text}" | by reason, see below |
| `outdated_reasons` has `new_commits` | "This PR has new commits since the brief was generated. Regenerate to update it." | - |
| `outdated_reasons` has `new_intent`, no new commits | "The intent changed since the brief was generated. Regenerate to update it." | - |
| `outdated_reasons` has `new_review`, no new commits | "A newer review is not in this brief. Regenerate to include its findings." | - |
| Gap `no_intent` | "The intent of this PR was not available, so the brief was made without it." | - |
| Gap `blast_incomplete` | "The blast radius was incomplete when the brief was made. Some callers may be missing." | - |
| Gap `files_not_refreshed` | "GitHub could not be reached. The brief uses the files stored earlier." | - |
| Gap `files_cut` | "Based on {given} of {total} files. The rest was not considered." | - |
| Gap `findings_outdated` | "{outdated} of {total} findings may be outdated: the PR may have commits newer than their review. They may already be fixed. Run a new review, then regenerate." With one finding in total: "The finding used here may be outdated: the PR may have commits newer than its review. It may already be fixed. Run a new review, then regenerate." | - |

| Reason | Reason text | Action |
|---|---|---|
| `no_key` | "There is no API key for the chosen model." | link "Open Settings" to the page with the keys |
| `no_files` | "This PR has no changed files that DevDigest knows of." | - |
| `model_error` | "The model request failed." | - |
| `timeout` | "The model did not answer in 90 seconds." | - |
| `invalid_output` | "The model gave an answer that could not be used." | - |
| `internal` | "DevDigest could not make the brief." | - |

"{age} ago" below a minute reads "just now". The gaps describe the brief on the screen, not the failed attempt after it.

## 4. Arriving in Files changed (AC-46)
Source: `DiffFileCard` and `NavToast` in `diff.jsx` and `screen_pr_detail.jsx`.

- The tab "Files changed" is the current tab. The opened file has a blue border until the user opens another file from the brief or leaves the tab.
- The header of the file stands right below the sticky header of the page and of its group, not covered by them.
- With a line: the line is in view and its background is highlighted once for about 2 seconds; with reduced motion the highlight appears and disappears without an animation.
- The message "File not in this PR's diff" is the product's usual toast with a warning icon. After a press in the brief the Overview tab stays (AC-45); with an address that names such a file the Files changed tab shows its list from the top (AC-56).
- The file stands in the address of the page (AC-53). Opened from such an address or reloaded, the tab looks the same as after a press. When the user changes the tab, the file and the line leave the address.
- The browser's Back returns to the Overview tab at the same place, with the keyboard focus on the pressed control (AC-54).

## 5. Where the design is knowingly not followed
Explains only, no criterion.

- Intent, Description and Blast radius are always shown, in their own cards. In the design they appear only with the brief, Risk areas stand inside the Intent card, and there is no Description: the request wants the brief next to the existing cards.
- No verdict, score, number of findings and cost badge above the brief, no "Prior PRs touching these files": decision 1. The summary is the text of the brief, not of an agent review.
- "Regenerate" is a button with a word instead of an icon only, because the banner that held the icon is not there.
- Severity stands as a word beside the icon: in the design only the colour says it.
- The arrow before a review focus item became a number: the order is the message.
- "Generate brief" has the normal button style: white text on the blue button has a contrast of 3.7:1 in the dark theme, below NFR-5. Quiet texts use the secondary text colour for the same reason.
- Review focus items have a line only when it comes from a finding that is not possibly outdated: the model does not see the diff, so it cannot know other lines, and a line of an older commit may now be another one.
- The source line is added: accepted proposal P-1. The cost stands there, not in a banner. The address with the file and the way back are added: accepted proposal P-2.
- The old brief stays on the screen while a new one is made; in the design it is replaced by the placeholder.
