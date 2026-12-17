---
name: ux-states-a11y
description: "Use when writing requirements for a DevDigest screen before it is built - a spec.md, ui.md, acceptance criteria or non-functional requirements for anything in client/ - and when deciding which states a screen needs, where an error is shown, or which accessibility numbers apply. Symptoms: muted or coloured text, a white label on the blue button, form fields, Modal, Drawer, Dropdown, Tabs, Toggle, Checkbox or a toast in the design; 'accessible' written without a number."
---

# UX states and accessibility of a DevDigest screen

WCAG itself you know. What you cannot guess is **where this product's UI kit falls short of it**: a spec that says
"4.5:1" and draws the text in `--text-muted` contradicts itself, and nobody notices until review.

Checked in the code on 2026-12-13. If a line matters to a requirement, open the file: the kit may have changed.

## The rule for a kit shortfall

`client/src/vendor/ui/**` is vendored: a feature does not edit it. So when the feature uses a part from the tables below:

1. Write the requirement with its number, for the feature's own screen.
2. Choose a colour or part that meets it, when there is one. Done.
3. When there is none, it is a question to the owner, with these options: the feature adds what is missing around the
   part; the deviation is accepted and written down as such; the kit is changed under a spec of its own.

Never promise in a criterion what the part cannot do, and never fix the kit "along the way".

## Colours

Contrast on `--bg-primary` / `--bg-surface` / `--bg-elevated` / `--bg-hover`, lowest to highest. Needed: 4.5 for
text (3 from 24 px, or 18.66 px bold), 3 for icons, dots and the borders that identify a control.

| Token (`styles.css`) | Dark | Light | As text |
|---|---|---|---|
| `--text-primary` | 13.3-16.9 | 15.8-17.7 | yes |
| `--text-secondary` | 5.5-7.0 | 6.2-6.9 | yes - the quietest text colour that passes |
| `--text-muted` | 2.9-3.7 | 3.1-3.4 | **no**: only decoration or a disabled control |
| `--accent-text` | 8.0-10.1 | 6.1-6.8 | yes - blue text |
| `--accent` | 4.2-5.4 | 4.6-5.2 | not on `--bg-hover` in dark |
| `--crit` | 4.1-5.3 | 4.3-4.8 | not on `--bg-hover` |
| `--warn` | 7.2-9.2 | **2.9-3.2** | **no** in light; as a dot, not on `--bg-hover` in light |
| `--ok` | 6.1-7.8 | **3.4-3.8** | **no** in light; a dot or icon is fine |
| `--info` | 3.2-4.1 | 4.3-4.8 | no in dark, not on `--bg-hover` in light; it is grey, not blue |
| `--stale` | 3.2-4.1 | **2.3-2.5** | no; not even as a dot in light |
| `--border-strong` | 1.4-1.7 | 1.3-1.5 | a border alone does not identify a control |
| white on `--accent` (primary button) | **3.7** | 5.2 | **no** in dark: button labels are 12.5-14 px |

Dimming with `opacity` lowers all of these. Severity, category and state always come with a word or an icon, not colour alone.

## Parts of the kit

| Part | Gives | Does not give |
|---|---|---|
| `TextInput`, `SelectInput`, `Textarea`, the search in `SearchableSelect` | - | visible focus: `outline: none` inline wins over the global ring |
| `FormField` | label, hint, `*` | the label is not tied to the field; no place for an error; the hint is `--text-muted` |
| `Modal`, `Drawer` | `role="dialog"`, close button | Escape, focus moved in, kept in and returned; an accessible name |
| `Dropdown` | closes on an outside click | Escape, arrow keys, `aria-expanded`; the remove icon inside an item cannot be reached by keyboard |
| `SearchableSelect` | arrows, Enter and Escape once it is open | opening from the keyboard |
| `Tabs`, `Chip` | real buttons | the selected state for a screen reader (no `role="tab"`, no `aria-pressed`) |
| `Toggle` | `role="switch"` | a name; takes no label |
| `Checkbox` | `role="checkbox"`, a visible label | 24 x 24 px: the box is 16 |
| `IconBtn` | a name from `label`, 30 px | a disabled state |
| `Button` | `loading`: spinner and disabled | focus kept: a disabled button drops it; "in progress" is not announced |
| `ProgressBar` | - | role and value; show the percent as text |
| `EmptyState` | icon, title, body, one button | another button icon than "+" |
| `ErrorState` | `role="alert"`, title, body, Retry | a translated "Retry": the word is fixed in the kit |
| `Skeleton` | the shape | any announcement: add a `role="status"` text |
| Toast (`lib/toast.tsx`) | announced politely, dismiss button | more than 4 s on screen; an action such as Undo |

Already there, no requirement needed: a 2 px focus ring on everything that does not switch it off, and animations cut
under `prefers-reduced-motion`.

## Where each state goes

| State | Pattern in this product |
|---|---|
| Loading | `Skeleton` in the shape of the content. Existing data stays on screen during a refetch |
| Empty | `EmptyState` with the next step. "Nothing exists yet" and "the filter hides everything" are two texts; the second offers to clear the filter |
| Screen failed to load | `ErrorState` with Retry, in place of the failed block only |
| Field is wrong | text at the field, focus goes there |
| Action failed | toast, or text in place - one of them: a failed mutation raises a global toast by itself, so "shown in place" has to say "and no toast" |
| Error the user must act on | never only a toast: it is gone in 4 s |
| Partial, stale, degraded | the data stays, with a label that names the reason and, if there is one, the action that fixes it |
| Unknown number | "—", never 0 |

## Numbers for requirements

WCAG 2.2, levels A and AA. Take only those the feature touches, each with how to check it.

| Requirement | Criterion |
|---|---|
| Text 4.5:1, large text 3:1; controls and meaningful graphics 3:1 - in **both** themes | 1.4.3, 1.4.11 |
| Pointer target 24 x 24 CSS px, or the same spacing around it | 2.5.8 |
| Everything works from the keyboard; focus is visible, not fully covered by a sticky header, in a logical order | 2.1.1, 2.4.3, 2.4.7, 2.4.11 |
| Dragging has an alternative with single clicks | 2.5.7 |
| Every control has a name, a role and its state | 4.1.2 |
| Results that appear without a page change are announced, focus stays | 4.1.3 |
| An input error is named in text at its field | 3.3.1 |
| A tooltip can be dismissed, hovered, and opens on focus | 1.4.13 |
| No two-way scrolling at 320 CSS px, except code, diffs and tables | 1.4.10 |

Source: https://www.w3.org/TR/WCAG22/ (read 2026-12-13).
