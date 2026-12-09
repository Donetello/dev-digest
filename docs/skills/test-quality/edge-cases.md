---
name: edge-cases
description: Use when tests cover only typical inputs: flag missing boundary and corner cases (empty, zero, negative, max, null, duplicates, unicode, time zones) for the changed code.
type: rubric
---
# Missing edge cases

A test that checks one "typical" value proves the happy path only. For each changed function, check whether the tests try the boundaries that matter for its inputs:

- **Collections:** empty, one element, duplicates, very large.
- **Numbers:** 0, negative, the exact limit (`== max`), limit ± 1, fractions/rounding, `NaN`.
- **Strings:** empty, whitespace only, very long, unicode / emoji, different case.
- **Optional values:** `null`, `undefined`, missing key.
- **Dates and time:** month/year end, leap day, DST change, time zone other than UTC.
- **Concurrency/order:** the same call twice, out-of-order events.

Report a finding only for a boundary that **this code actually reaches** (the code compares, slices, divides, rounds or indexes on it). Name the boundary value and what the code would do with it. Severity: WARNING if the boundary would produce a wrong result or an exception, SUGGESTION otherwise.
