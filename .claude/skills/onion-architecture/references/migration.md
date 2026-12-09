# Converting an existing module

Use when a task asks to bring a module in line, or when you choose to while working in it. One module per change; keep
behaviour identical (no API or schema changes in the same change).

List the module's frozen departures first:

```
node .claude/skills/onion-architecture/scripts/check-layers.mjs --all
```

## Order (each step leaves tests green)

1. **Domain types.** Create `domain.ts`. For every row type the service or helpers use (`AgentRow`, `PullRow`), write
   the domain type the business needs. Move pure rules and constants out of `helpers.ts` / `constants.ts` /
   `service.ts` into it.
2. **Port.** Create `ports.ts` with `<Name>Repo` (the methods the service already calls, retyped to domain types) and
   `<Name>Deps` (exactly the container members the service reads — grep `this.container.`), plus `Log` if it logs.
3. **Repository.** Add `implements <Name>Repo`; map rows → domain in private functions; stop exporting row types.
   If the service opened transactions or passed `Db`/`tx`, add a callback-style port method instead.
4. **Container.** Add a getter typed as the port (+ `ContainerOverrides` entry). Remove `new <Name>Repository(` from
   the service and routes.
5. **Service.** Constructor takes `deps: <Name>Deps` (+ `log?: Log`). Replace `this.container.x` with `this.deps.x`,
   drop imports of `container.ts`, `repository.ts`, `db/**`, `fastify`. Return domain types.
6. **Presentation.** Move DTO mappers (`to<Name>Dto`) to `schemas.ts`; call them in `routes.ts`. A module whose routes
   talked to a repository gets a `service.ts` with one method per use case.
7. **Tests.** Service tests switch to in-memory ports built from domain types; SQL assertions move to `*.it.test.ts`.
8. **Shrink the baseline.**

   ```
   node .claude/skills/onion-architecture/scripts/check-layers.mjs --update-baseline
   ```

   It refuses to add entries; the count must go down. Then `pnpm typecheck`, `pnpm lint`, `pnpm test` in `server/`.

## Suggested order of modules

Smallest blast radius first: `workspace` → `settings` → `agents` → `pulls` → `repos` → `reviews` → `repo-intel`.
`agents` is the best first full example: one repository, clear row → DTO mapping, a versioning rule that belongs in
`domain.ts`.

## Shared repositories

`container.agentsRepo` is already consumed by other modules. When converting `agents`, keep the getter name, change its
type to the port, and let consumers list it in their own `Deps`.
