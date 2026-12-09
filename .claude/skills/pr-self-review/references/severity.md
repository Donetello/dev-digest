# Severity rubric

The review skills use different vocabularies (`react-best-practices` tags rules CRITICAL/HIGH/…, `security` works by
confidence, most have no levels). Every finding is normalised to one of three levels. Judge by consequence, not by
how strongly a skill words its advice.

## critical - blocks the PR

Only for an **added line of this diff** and only when one of these is true:

1. **The skill itself tags the rule CRITICAL** (e.g. `react-best-practices`: component defined inside a component,
   state that should be derived, index keys on a reorderable list).
2. **Exploitable vulnerability, high confidence** (`security`): injection (SQL built by concatenation / `sql.raw`
   with request data, command or path injection), a secret or token committed, missing or bypassable authorization,
   SSRF, unsafe deserialisation, `dangerouslySetInnerHTML` with unsanitised input. You must be able to point at the
   untrusted source and the sink. "Could be risky" is not critical.
3. **Data loss, corruption or broken correctness**: destructive or non-backward-compatible schema change without a
   migration path, multi-step write without a transaction where a partial write corrupts state, unbounded
   `UPDATE`/`DELETE`, a server/client boundary violation that breaks the build or leaks server-only code/secrets to
   the browser, a request body or query used without validation where the schema is the contract.
4. **Do-not-touch violation** (`CLAUDE.md`): existing migration edited/renamed/deleted, vendored code changed,
   `vendor/shared` changed in only one of the two packages. The script detects and adds these itself.

## major - should be fixed, does not block

A real violation of a stated rule with a concrete cost: wrong layer or folder for new code, missing error handling on
an I/O path, an N+1 query, missing index for a new lookup, `any` or an unchecked cast hiding a real type hole, a test
that asserts implementation details, a missing `key`/dependency that can cause a stale UI but not data damage.
Also: anything that would be critical but sits in pre-existing code or was not confirmed by the verifier.

## minor - optional

Readability, naming, a simpler equivalent, a preferred-but-not-required pattern.

## Calibration

| Situation | Level |
|---|---|
| `sql.raw(\`... ${request.query.q}\`)` in a route | critical |
| Same pattern, but the value is a hard-coded constant | not a finding |
| `useEffect` that copies props into state | critical (skill tags it) |
| New component placed in `components/` though used by one route | major |
| New column `NOT NULL` without default on an existing table | critical |
| New nullable column without an index, no query uses it yet | not a finding |
| `as any` in a test helper | minor |
| Suspicious code on a line the diff did not touch | major at most, with "pre-existing" |

When torn between two levels, pick the lower one and say why in `evidence` - a false critical costs the author a
blocked PR, and the verifier will re-check anything you do mark critical.
