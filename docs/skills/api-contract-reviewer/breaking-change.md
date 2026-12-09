---
name: breaking-change
description: Flag any change that removes, renames or re-routes a public endpoint, or narrows what an existing endpoint accepts, so that a client written against the old contract stops working.
type: security
---
# Breaking change

A breaking change is an edit after which a caller that worked yesterday fails today without touching its own code. This skill owns the routes and the request side, and it owns the single finding for any removal or rename: other skills add their points to that finding instead of raising their own.

Assume every route registered on the router is public unless its path or a comment marks it internal (for example an `/internal/` prefix).

Look in the diff for:

- a route removed, renamed, or moved to another path or HTTP method;
- a new required parameter, header or body field with no default;
- a tightened validation on an existing route (an enum shrinks, a max length drops);
- a status code that changes meaning (200 becomes 202, 404 becomes 410);
- an auth requirement added to a route that was open.

Severity: CRITICAL for a removed or renamed route, a changed method or path, or a new required input with no default, because existing callers fail immediately. CRITICAL also for an endpoint that newly requires authentication or a new permission, since anonymous or existing callers get rejected. WARNING for a tightened validation on a route kept under the same path, since it may reject some existing callers, and for a changed success or error status code for the same outcome, since clients may branch on it. In the suggested fix, name the missing step (keep the old route as an alias, or deprecate it first) so the author knows how to avoid the break. Cite the `file:line` of the changed route or validator.

Do not flag: a working alias or redirect that keeps the old contract alive, additive changes such as a new optional parameter, internal routes and private helpers, or a route behind a flag that is off. Flagging those teaches the team to ignore the reviewer.

Response fields belong to `response-schema`, the version number to `semver-discipline`.

Bad (old path disappears):
```diff
-app.get('/v1/users/:id', getUser)
+app.get('/v1/accounts/:id', getUser)
```

Good (old path kept as an alias):
```diff
+app.get('/v1/accounts/:id', getUser)
 app.get('/v1/users/:id', getUser) // alias, deprecated
```
