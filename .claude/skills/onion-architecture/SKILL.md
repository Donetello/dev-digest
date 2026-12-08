---
name: onion-architecture
description: "Use when creating or changing backend code under server/src/modules, server/src/adapters, server/src/platform, server/src/container.ts or reviewer-core/src - a new endpoint, feature module, service, repository, port, adapter or domain rule; when deciding which file a piece of backend logic belongs in; when reviewing a backend change for structure. Symptoms: a service imports repository.ts, db/, drizzle-orm, fastify or the Container; a route handler queries the database or builds a repository; a repository returns raw table rows; the port interface sits next to its implementation; the service returns an HTTP DTO."
metadata:
  tags: onion-architecture, clean-architecture, ports-and-adapters, fastify, drizzle, zod, dependency-injection, backend, layers
---

# Onion Architecture (backend)

## The one rule

Source dependencies point **inward only**:

```
routes.ts ──► service.ts ──► domain.ts ◄── repository.ts / adapters/**
(presentation) (application)  (domain)      (infrastructure)
                   │                              ▲
                   └──► ports.ts ◄── implements ──┘      container.ts wires everything
```

An inner file never imports an outer one — **not even for a type**. Inner rings own the interfaces; outer rings implement them.

## A module is exactly these files

`server/src/modules/<name>/` — flat files, the role is in the name.

| File | Ring | Contains | May import |
|---|---|---|---|
| `domain.ts` | Domain | Entity types, invariants, limits, pure functions. No I/O, no async infrastructure. | other `domain.ts` of the same module, `zod`, type-only `@devdigest/shared`, `@devdigest/reviewer-core` |
| `ports.ts` | Application | Interfaces the service needs: the repository port, `<Name>Deps`, a narrow `Log` type. Speaks domain types only. (A port implemented by an **adapter** goes to `platform/ports.ts` — adapters cannot import modules.) | `domain.ts`, `platform/ports.ts`, `@devdigest/shared` |
| `service.ts` (+ other use-case files) | Application | Use cases: orchestrates ports, applies domain rules, owns the transaction boundary, throws `AppError`. Returns **domain types**. | `domain.ts`, `ports.ts`, `platform/*` (not the container) |
| `repository.ts` | Infrastructure | The only place with Drizzle. `implements` the port from `ports.ts`; maps table rows ⇄ domain types inside the file. | `ports.ts`, `domain.ts`, `drizzle-orm`, `db/**` |
| `schemas.ts` | Presentation | Zod request/response schemas, DTO types, `to<Name>Dto(domain)` mappers. | `domain.ts`, `zod`, `@devdigest/shared` |
| `routes.ts` | Presentation | Fastify plugin: schema → `getContext` → one service call → DTO. No branching on business rules, no queries. | `service.ts`, `schemas.ts`, `_shared`, `fastify`, the container (to hand it to the service) |

Outside the module:

- `src/container.ts` — composition root. The **only** place that does `new <Repository>(…)` / `new <Adapter>(…)`. Exposes each as a getter **typed as the port**.
- `src/adapters/<thing>/` — implementation of an external-service port (`fetch`, SDKs, `fs`, child processes live only here). The port type always lives in `platform/ports.ts` (or `@devdigest/shared`); a mock goes in `adapters/mocks.ts`.
- `src/platform/config.ts` — every new env var. Secrets come through `SecretsProvider`, read in `container.ts`.
- `reviewer-core/src` — innermost ring: pure logic, `zod` only, the LLM arrives as an injected `LLMProvider`.

A module too small for a rule today still gets `ports.ts` + `service.ts`; `domain.ts` appears with the first type or rule.

## Writing backend code

1. **Name the ring of every file you will touch or create** before writing it (table above; unsure → [references/layers.md](references/layers.md)).
2. **Write inward-out:** `domain.ts` → `ports.ts` → `service.ts` → `repository.ts` → `container.ts` getter → `schemas.ts` → `routes.ts`.
3. **Wire through structural typing:** the service takes `deps: <Name>Deps`; the route passes the container, which satisfies it: `new NotesService(container, app.log)`. The service file never mentions `Container`.
4. **Test by ring:** domain + service — hermetic unit test with an in-memory port built from **domain types**; repository — `*.it.test.ts` on real Postgres; routes — `app.inject`.
5. **Run the check and read its output:**

   ```
   node .claude/skills/onion-architecture/scripts/check-layers.mjs
   ```

   plus `pnpm lint` in `server/` (module → adapter, module → sibling module, infrastructure → module are enforced there). The work is done when both report zero new violations.

Full worked module (every file, the container getter, the test): [references/example-module.md](references/example-module.md).
Practices per tool (Fastify, Zod, Drizzle, DI, adapters, tests): [references/tooling.md](references/tooling.md).

## When the check fails

The fix is always to **move code to the ring it belongs to**. The rule file `depcruise.onion.cjs` and the baseline `known-violations.json` describe the architecture — they are not edited to make a change pass. `--update-baseline` only ever removes entries.

| Violation | Move |
|---|---|
| `only-repository-touches-db` | Query → a method on the repository port. A row type (`db/rows.ts`, `$inferSelect`) → a domain type in `domain.ts`, mapped inside `repository.ts`. |
| `application-does-not-import-repository` | Declare the interface in `ports.ts`; the service imports that; `container.ts` constructs the class. |
| `routes-call-services-only` | Add the use case to `service.ts` (create the service if the module has none) and call it from the handler. |
| `container-is-not-a-service-locator` | Declare `<Name>Deps` in `ports.ts` listing exactly what is used; type the constructor with it. |
| `fastify-stays-in-presentation` | Pass plain values (`workspaceId`, `userId`, input). For logging declare `Log` in `ports.ts`. |
| `schemas-are-presentation` | Service returns the domain type; `routes.ts` maps it with `to<Name>Dto`. |
| `domain-is-pure` / `domain-no-frameworks` | The dependency is not domain: move that code out to `service.ts`, or put an interface in `ports.ts`. |
| `core-is-pure` / `core-no-io` | Keep the SDK/I-O in a `server` adapter behind `LLMProvider` (or a new port); pass it in. |

## Existing code

Older modules predate these rules; their 40 departures are frozen in `known-violations.json` (see `--all`). When a task touches such a file:

- Code you add follows the table above, even if the neighbouring lines do not.
- A new use case in a legacy module goes in its own file with its own narrow `Deps`; the legacy caller (which still holds the `Container`) passes `this.container` to it. The new file never imports `container.ts`.
- You do not have to convert the whole module; if you do, follow [references/migration.md](references/migration.md) and shrink the baseline.
- `server/CLAUDE.md` still describes the older, looser convention ("handler calls a service or a repository"). For new code this skill is the stricter rule.

## Not checked by the script — check yourself

- A handler with an `if` on business state, a loop over rows, or two service calls glued together → that is a use case; it goes to `service.ts`.
- `new SomethingRepository(` or `new SomethingAdapter(` anywhere but `src/container.ts`.
- A repository method that decides something (limits, status transitions) → the decision goes to `domain.ts` / `service.ts`; the repository only reads and writes.
- An in-memory test double shaped like a table row instead of a domain type → the port leaks persistence.
- A pure function parked in `adapters/` because an adapter uses it → move it to the module's `domain.ts` (or `platform/` if several modules need it).

Sources and further reading: [references/sources.md](references/sources.md).
