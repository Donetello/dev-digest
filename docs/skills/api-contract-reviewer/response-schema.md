---
name: response-schema
description: Flag any change to the shape of an existing response that a client may parse: a removed or renamed field, a changed type, a field that may now be null or absent, or a new or renamed enum value.
type: security
---
# Response schema

Clients deserialize responses into types, so a shape change breaks them even when the route stays the same. This skill owns the response side only; routes and request validation belong to `breaking-change`, and the version number to `semver-discipline`.

Look in the diff for:

- a field removed or renamed in a returned object, DTO mapper or serializer;
- a changed type (`id` from number to string, a date from epoch to ISO string);
- a field that was always present and can now be null or missing, because clients stop checking what they never had to check;
- a changed envelope (`[...]` becomes `{ items: [...] }`), changed pagination keys or error body;
- a new value added to an enum field clients switch on, or a value renamed (a rename is a new value plus a missing old one), because an exhaustive switch or default branch may mishandle it.

Severity: CRITICAL when an existing field of a public response is removed, renamed or retyped, since every consumer breaks at once. WARNING when a field may become null or absent, or an enum gains or renames a value, because a defensive client may survive. Quote the old and new field and cite `file:line`. If the removal also removes a route, leave the route to `breaking-change`.

Do not flag: a new optional field (clients ignore unknown keys), a nullable field that is now always present (callers already handle both), an enum value the server simply stops sending, internal types that never reach a serializer, or a change to a test fixture alone.

Bad (a pure rename):
```diff
 res.send({
-  createdAt: user.createdAt.toISOString(),
+  created: user.createdAt.toISOString(),
 })
```

Good (new name added, old one kept until it is deprecated):
```diff
 res.send({
   createdAt: user.createdAt.toISOString(),
+  created: user.createdAt.toISOString(),
 })
```
