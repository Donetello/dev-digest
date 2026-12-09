---
name: semver-discipline
description: Flag any breaking change that ships with no major version bump or new /vN/ prefix, or with a wrong bump, when the diff touches a version, a /vN/ path or a changelog.
type: security
---
# Semver discipline

Version numbers are how consumers decide whether an upgrade is safe, so the number must match the change. This skill reports the version number only. Whether a change is breaking is decided by `breaking-change` and `response-schema`, and this skill never repeats their finding.

It acts only when the diff touches a version: `version` in package.json, the OpenAPI `info.version`, a `/vN/` path prefix, or a changelog. If none of these appears in the diff, add nothing, because a reviewer that asks for a bump on every change is noise.

The rule: removing or retyping anything public needs a major bump (or a new `/v2/` prefix with `/v1/` kept); backwards-compatible additions need a minor bump; a fix with no contract change needs a patch.

Severity: WARNING when a breaking change comes with a minor or patch bump, or a `/vN/` prefix is replaced in place. SUGGESTION when a major bump has no changelog or migration note, and when a major bump is not needed for a purely additive change, since it pushes consumers to skip upgrades. Say which change forces which bump, in a clause, so the author can act.

Do not flag: a private package that never publishes and has no `/vN/` prefix in its routes (path versioning counts even when the package is private), a diff with no contract change, or pre-1.0 versions where the project says any release may break.

Bad (route removed, only a minor bump):
```diff
-app.get('/export', exportAll)
```
```diff
-  "version": "1.4.2",
+  "version": "1.5.0",
```

Good (same removal, major bump and a changelog line):
```diff
-  "version": "1.4.2",
+  "version": "2.0.0",
```
Changelog: "Removed GET /export, use POST /exports."
