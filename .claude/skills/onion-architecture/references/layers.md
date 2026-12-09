# Layers — where does this code go?

## Rings in this repository

| Ring | Paths | Knows about |
|---|---|---|
| Domain | `server/src/modules/<name>/domain.ts` (or `domain/**`), `reviewer-core/src/**` | nothing outside itself (+ `zod`, shared contract types) |
| Application | `modules/<name>/service.ts`, `ports.ts`, other use-case files (`run-executor.ts`, `pipeline/**`); `platform/ports.ts`; pure helpers in `platform/` | domain |
| Infrastructure | `modules/<name>/repository.ts` (or `repository/**`), `src/adapters/**`, `src/db/**` | application ports, domain, its own libraries |
| Presentation | `modules/<name>/routes.ts`, `schemas.ts`, `modules/_shared/**` | application, domain |
| Composition root | `src/container.ts`, `src/app.ts`, `src/server.ts`, `modules/index.ts` | everything |

`@devdigest/shared` (`src/vendor/shared`) holds wire contracts and the external-service port interfaces. It is vendored and
duplicated in `client/` — import from it, do not add to it for a server-only need (use `platform/ports.ts` or the module's
`ports.ts`).

## Decision table

| You are writing… | File |
|---|---|
| A type that describes a business thing (Note, Agent, Finding) | `domain.ts` |
| A limit, a status transition, a score formula, a validation that needs no I/O | `domain.ts` (pure function or constant) |
| "Load X, check rule, write Y, notify Z" | `service.ts` |
| An interface the service calls to reach the database | `ports.ts` (`<Name>Repo`) |
| An interface implemented by an adapter (any external system: HTTP, SDK, filesystem) | `platform/ports.ts` — always, even with one consumer: `adapters/` may not import `modules/` |
| An env var, a default, a feature flag | `platform/config.ts` (`AppConfig`); secrets — `SecretsProvider`, never `AppConfig` |
| A Drizzle query, a join, `.for('update')`, a row → domain mapper | `repository.ts` |
| An HTTP call, SDK call, child process, filesystem access | `src/adapters/<thing>/` behind a port |
| A Zod schema for params/body/response, a domain → DTO mapper | `schemas.ts` |
| Reading `req`, setting a status code, choosing a rate limit | `routes.ts` |
| `new` of a repository or adapter, reading a secret to build a client | `src/container.ts` |
| A pure function used by several modules | `platform/<topic>.ts` |
| Prompt assembly, grounding, structured-output parsing | `reviewer-core/src` |

## Import matrix (row may import column)

| | domain | ports | service | repository | schemas | routes | adapters | db / drizzle | fastify | container |
|---|---|---|---|---|---|---|---|---|---|---|
| **domain** | ✓ | – | – | – | – | – | – | – | – | – |
| **ports** | ✓ | ✓ (+ `platform/ports`) | – | – | – | – | – | – | – | – |
| **service** | ✓ | ✓ | ✓ | – | – | – | – | – | – | – |
| **repository** | ✓ | ✓ | – | ✓ | – | – | – | ✓ | – | – |
| **schemas** | ✓ | – | – | – | ✓ | – | – | – | – | – |
| **routes** | ✓ | ✓ | ✓ | – | ✓ | ✓ | – | – | ✓ | ✓ |
| **adapters** | – | `platform/ports` | – | – | – | – | ✓ | – | – | – |
| **container** | ✓ | ✓ | ✓ | ✓ | – | – | ✓ | ✓ | – | ✓ |

Type-only imports count: `import type { Db }` in a service is still a dependency on infrastructure.

## Who enforces what

| Rule | Tool |
|---|---|
| module → sibling module, module → `adapters/`, `platform`/`adapters`/`db` → modules or composition root | ESLint, `pnpm lint` in `server/` |
| Everything in the import matrix about `domain`, `service`, `repository`, `schemas`, `routes`, `container`, `db`, `fastify`; purity of `reviewer-core` | `scripts/check-layers.mjs` (dependency-cruiser, rules in `depcruise.onion.cjs`) |
| Logic placement inside a file (thin handlers, decisions out of repositories, `new` only in the container) | review — see "Not checked by the script" in `SKILL.md` |

## Cross-module needs

A module never imports a sibling. When `reviews` needs agents data:

1. The owning module exposes a port type (in its `ports.ts`, or `platform/ports.ts` when shared).
2. `container.ts` exposes the implementation as a getter typed as that port.
3. The consumer lists it in its `<Name>Deps`.
