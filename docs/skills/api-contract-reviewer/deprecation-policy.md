---
name: deprecation-policy
description: Flag any deprecated public item that lacks a marker, a named replacement or a removal date, and any deprecated route switched off before its announced date.
type: security
---
# Deprecation policy

Removing something public in one step gives consumers no time to move. The safe path is to mark it, keep it working, and remove it later. This skill owns that process only. It never reports a removal itself: when the removal is a breaking change, `breaking-change` raises the one finding, and you mention the missing deprecation step inside its suggested fix instead of adding a second finding.

Look in the diff for:

- an item that is being deprecated but has no machine-readable marker: no `Deprecation` or `Sunset` response header, no `deprecated: true` in the OpenAPI spec or schema, no `@deprecated` JSDoc;
- a deprecation that names no replacement, or no removal date or version, so consumers cannot plan;
- a deprecated route that now errors, or loses behaviour, before the announced date.

Severity: SUGGESTION when a marker, replacement or date is missing. WARNING when a deprecated route is switched off before its date, since callers were promised time. Cite the line that marks or changes the item.

Do not flag: a new deprecation that already has all three parts, a deprecation marker shipped in an earlier release, internal or non-exported code, or a plain removal of a public item (that belongs to `breaking-change`).

Bad (marked in a comment only, no replacement and no date):
```diff
+// deprecated: do not use
 app.get('/v1/export', exportAll)
```

Good:
```diff
 app.get('/v1/export', (req, reply) => {
+  reply.header('Deprecation', 'true')
+  reply.header('Sunset', 'Sat, 01 Jun 2027 00:00:00 GMT')
+  reply.header('Link', '</v1/exports>; rel="successor-version"')
   return exportAll(req, reply)
 })
```
