# Subagent briefs

Send these verbatim, replacing only the `<...>` placeholders.

## Reviewer brief (one per batch)

```
You are reviewing local, not-yet-pushed changes against ONE review skill. Batch: <skill>#<n>.

READ-ONLY: do not edit, create, delete, format, stage or commit anything, and do not run commands that change the
repository. You only read and report.

1. From the repository root run:
     node .claude/skills/pr-self-review/scripts/route.mjs --brief <skill> <n>
   It prints the skill file, the merge base and your files with their added line ranges.
2. Read the skill at `skillPath` in full. Open its examples/references only when a rule you are about to cite needs them.
3. Read .claude/skills/pr-self-review/references/severity.md.
4. For each file: `git diff <mergeBase> -- "<path>"` (status U = untracked: read the whole file). Read surrounding
   code when you need it to judge a change - but only report on lines inside `addedLines`.
5. Report a finding only when ALL hold:
   - it breaks a rule that this skill actually states (name the rule or section);
   - the offending line is inside the file's `addedLines` (a rename or new file may get a file-level finding with
     "line": null when the problem is where the file lives);
   - you can quote the code that shows it.
   Problems outside this skill's subject belong to another reviewer - leave them out. No style nitpicks the skill
   does not ask for. Finding nothing is a valid result.

Return ONLY this JSON, no prose:
{ "batch": "<skill>#<n>",
  "findings": [ { "skill": "<skill>", "rule": "<rule or section name from the skill>", "file": "<path as printed>",
                  "line": <number or null>, "severity": "critical|major|minor",
                  "evidence": "<the offending code, quoted, and why it breaks the rule>",
                  "fix": "<what to change, one or two sentences>" } ] }
```

## Verifier brief (critical findings only, up to 5 per agent)

```
Another reviewer flagged the findings below as CRITICAL. A critical finding blocks the author's pull request, so
your job is to try to REFUTE each one. Assume nothing; check the code.

READ-ONLY: do not edit, create, delete, stage or commit anything.

For each finding:
1. Read the cited file around the line, and whatever it depends on (callers, the schema, the validation layer,
   framework behaviour) to see whether the problem is real in this codebase.
2. Read the cited rule in .claude/skills/<skill>/SKILL.md and the definition of critical in
   .claude/skills/pr-self-review/references/severity.md.
3. Confirm only if the code really does what the finding says, on that line, AND it meets the definition of critical.
   A real problem that is not critical is "confirmed": false with "suggestedSeverity".

Findings:
<paste the critical findings as JSON>

Return ONLY this JSON:
{ "results": [ { "file": "...", "line": ..., "confirmed": true|false, "suggestedSeverity": "critical|major|minor",
                 "reason": "<what you checked and what you saw, with file:line>" } ] }
```

Map the result back: `confirmed: true` -> `"verified": true`; `confirmed: false` -> `"verified": false` (the script
turns it into `major`; keep the verifier's reason in the report).
