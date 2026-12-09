---
name: frontend-ui-architecture
description: "Use when deciding where frontend code lives or how to split it in a React or Next.js (App Router) codebase - creating, moving or renaming components, hooks, constants, utils/helpers/lib, types, API or data-access code; splitting a component that grew too large; placing business logic; choosing 'use client' / server-only boundaries, Server Actions or a data access layer; setting up folder structure, feature folders or import-boundary lint rules; planning the file tree of a new page or feature; reviewing a change for structure. Covers code organization and module boundaries only - not performance, styling, testing or framework API usage."
metadata:
  version: "1.0.0"
  updated: "2026-12-07"
---

# Frontend UI Architecture

Decision procedure for where React / Next.js code lives and how it is split. Organization and module boundaries only. Performance, hook rules, styling and framework API details belong to other skills or to the framework docs.

**Core principle: the import graph matters more than folder names.** No authoritative source prescribes one folder layout (React and Next.js both call themselves unopinionated), but every structured approach agrees on one invariant: imports flow one way, `shared -> features -> app`, and never sideways between siblings. Folder names are a vocabulary a team declares once; boundaries are what keep a codebase changeable.

## Step 0 - Follow the project before this skill

Do this before proposing any path. An existing convention, applied consistently, beats every default below, because a second convention in the same codebase costs more than an imperfect first one.

1. Read the project instructions (`CLAUDE.md`, `AGENTS.md`, package-level READMEs) for stated conventions.
2. Open two or three existing siblings of the thing being added (another route, feature, or component folder) and copy their shape: folder and file casing, which files sit beside a component (`constants.ts`, `helpers.ts`, `styles.ts`, `index.ts`, tests), import style.
3. Check `tsconfig.json` paths and the lint config for boundary or naming rules already enforced.
4. Use the defaults in this skill only where the project is silent or inconsistent.
5. When a default here conflicts with the project, follow the project and say so in one line. Never restructure existing code as a side effect of another task; propose that separately.

Edge cases:

- **Siblings disagree** (one page is thin, another is fat): the written convention in the project instructions decides; without one, follow the majority or the most recently written sibling, and name the inconsistency.
- **No project to inspect** (a new project, or only a snippet was given): use the defaults, and present paths and folder names as assumptions to confirm, because they are a vocabulary choice and not a fact about the codebase. Reuse whatever structure the given paths already reveal.
- **The natural home is off-limits** (vendored, generated or do-not-touch code): do not duplicate the code elsewhere to get around it. Raise it as an open question.

## Step 1 - Place by scope (the ladder)

Code starts at the lowest rung where all of its consumers can reach it and moves up only when a second real consumer appears. This applies equally to components, hooks, constants, types and functions.

| Who uses it | Where it lives |
|---|---|
| One file | That file (not exported) |
| One component | That component's folder (`constants.ts`, `helpers.ts`, a sub-component folder) |
| One route (Next.js) | A private folder in that route segment: `_components/`, `_lib/` |
| One feature, several routes or components | That feature's folder |
| Two or more features or routes | Shared code, in a folder named for its purpose |

- Promote on the second consumer that exists today, not on a predicted one. Duplication is cheaper than the wrong abstraction.
- Promote by moving the code, never by importing sideways into a sibling's folder.
- Components used by one route sit side by side in that route's private folder. Nest a component inside another component's folder only when it is a private part of that component. Keep nesting to three or four levels; deeper than that, flatten.
- If shared code is used by one consumer again, moving it back down is fine.

## Step 2 - Keep imports one-way

```
shared (ui, lib, utils, config, types)  ->  features  ->  app / routes / pages
```

- A module imports only from layers to its left. Shared code never imports a feature; a feature never imports the app layer.
- Siblings do not import each other: feature A does not import feature B, and a route does not reach into another route's `_components/`. When two siblings need the same thing, promote it (Step 1) or compose them one level up.
- A path alias (`@/*`) shortens imports; it restricts nothing. Boundaries hold only when a linter checks them (see [references/enforcement.md](references/enforcement.md)).

## Step 3 - Pick the kind of module

The ladder decides how high code sits; this table decides what it is and which folder it gets at that height. A generic function with one consumer still stays beside that consumer. The exception is app-wide infrastructure that exists once per application (API client, env module, query client): it is shared from the start, so reuse the existing one before creating another.

| The code is... | It is a... | Default home |
|---|---|---|
| JSX plus event wiring | Component | Per the ladder |
| Stateful or effectful logic that calls React hooks | Custom hook, named for its use case (`useChatRoom`) | Beside its consumer, then per the ladder |
| A domain rule, calculation or data mapping that calls no hooks | Plain TypeScript function | The feature's own module (`helpers.ts`, `model/`, `domain/`) |
| A generic pure function with no domain words in it | Utility | `utils/`, grouped by topic |
| A configured client or wrapper around a third-party library | Adapter | `lib/`; a database client lives inside the server-only data layer instead |
| A fixed value | Constant | Per the ladder: top of the file for one file, `constants.ts` for one folder, a file named for its purpose (`routes`, `query-keys`, `config`) when global |
| Environment access | One validated env module | `config/env` or `env.ts`; nothing else reads `process.env` |
| A call to the backend | API-layer function plus query definition | The feature's `api/`, or the project's single API module |
| A type | Type | Beside the code it describes; shared only when two features need it |

**The hook test:** a function that calls no hooks is not a hook. Drop the `use` prefix and make it a plain function. A value computable from props or state needs neither state nor an effect; compute it during render.

**Vocabulary** (only where the project has not defined its own; sources do not agree on these words):
- `lib/` - adapters and configured instances of third-party libraries.
- `utils/` - generic pure functions with no React and no domain imports, split by topic rather than one growing file.
- `helpers.ts` or a feature's own `utils/` - domain-specific helpers; they stay in the feature.
- Anything with domain vocabulary in its name belongs to a feature, not to shared `utils`.

## Step 4 - Split components by responsibility, not by size

No authoritative source gives a line or prop limit. Split when one of these is true, even without reuse:

- A nested `renderX()` function inside a component: make it a component.
- Mutually exclusive render states (loading / empty / error / loaded): early returns, or one component per state.
- Boolean props that switch what is rendered (`isEditing`, `isCompact`, `isPrint`): explicit variant components composed from shared parts. A boolean that only tweaks a leaf (`disabled`) is fine.
- A prop passed through layers that do not use it: pass JSX as `children` or a slot first; reach for context after that.
- An effect with real logic: wrap it in a use-case-named hook.
- A component that both fetches and renders a large tree: separate the data hook from the view.

Composition preference, in order: plain props, then `children` / slots, then compound components sharing context, then explicit variants. Create only the variants that have a call site today, not every combination of the old flags; an optional extra that is independent of the mode (an admin link, an action button) is a slot, not a variant. Do not split a component with a single use case into configurable pieces just to look modular. One exported component per file; small private sub-components may stay beside it until they grow or gain a second consumer.

Details and examples: [references/components-and-logic.md](references/components-and-logic.md).

## Step 5 - Next.js App Router boundaries

Read [references/nextjs-app-router.md](references/nextjs-app-router.md) when the task touches `app/`, `'use client'`, Server Actions, Route Handlers or server-side data access. The short form:

- `page.tsx` and `layout.tsx` stay thin: resolve params, call a data function, compose components. No ORM calls, no `process.env`, no large JSX blocks, no `'use client'`.
- `'use client'` goes on the smallest interactive leaf. It marks an entry into the client module graph, so everything that file imports ships to the browser.
- Server-only modules begin with `import 'server-only'`. Never mix server-only and client-safe helpers in one file.
- When the app talks to a database directly, data access lives in one server-only data access layer that checks authorization and returns minimal DTOs. Server Actions are thin: validate, authorize, call the data layer, revalidate.
- Server Components read through the data layer directly, never by fetching the app's own Route Handlers.
- When the app is a client of a separate backend API, the equivalent of the data layer is a single API module plus query hooks; components do not call `fetch` themselves.
- For version-specific APIs (caching, `proxy.ts` vs `middleware.ts`, async request APIs), read the docs of the installed version (`node_modules/next/dist/docs/` when present) instead of recalling them.

## Barrels, naming, exports (defaults where the project is silent)

- No catch-all barrels (`components/index.ts`, `utils/index.ts`) and no `export *`. At most one explicit index per feature or component folder as its public API, if the project uses that pattern, and a separate one for server-only exports.
- kebab-case files and folders, PascalCase component identifiers. If the project already uses PascalCase component files, keep that.
- Named exports, except in files where the framework expects a default export (`page`, `layout` and the other special files).
- Relative imports inside a feature or component folder, the `@/` alias across modules.
- Tests, styles and types sit beside the code they belong to.

## What to hand back

When proposing or reviewing structure, give:

1. The file tree with full paths.
2. One line per file: what it holds and which rung of the ladder put it there (name the consumers for anything shared).
3. Any place where the existing project convention was followed instead of a default from this skill, or where the project is inconsistent.
4. For a new boundary: the lint rule that would enforce it, or a note that none exists yet.

## Common mistakes

| Mistake | Instead |
|---|---|
| Creating `features/`, `shared/` or a new casing in a project that already has another layout | Step 0: mirror the siblings |
| Putting a helper in shared `utils/` "because it might be reused" | Keep it beside its only consumer |
| Importing from another route's `_components/` or another feature's internals | Promote to shared, or compose one level up |
| `useSomething` that calls no hooks | Plain function |
| Business rules computed in `useEffect` + `setState` | Pure function called during render |
| One `utils.ts` holding the DB client, formatters and constants | Split by purpose and by environment (server-only vs client-safe) |
| `'use client'` at the top of a page | Server page, client leaf for the interactive part |
| Server Component fetching `/api/...` of the same app | Call the data layer function directly |
| Adding boolean mode props to an already-branchy component | Variant components |
| Quoting a line-count limit as a rule | Use the responsibility triggers in Step 4 |

## Reference files

- [references/placement.md](references/placement.md) - folder layouts (growth stages, feature folders, Feature-Sliced Design), constants, `lib`/`utils`/`helpers`, barrels, naming. Read when setting up or restructuring folders.
- [references/components-and-logic.md](references/components-and-logic.md) - split triggers with examples, composition patterns, hooks vs functions, layering business logic, state ownership, client API layer. Read when refactoring a component or placing logic.
- [references/nextjs-app-router.md](references/nextjs-app-router.md) - `app/` organization, server/client boundary, data access layer, Server Actions, Route Handlers, proxy/middleware. Read for any Next.js server-side structure question.
- [references/enforcement.md](references/enforcement.md) - lint and tooling configs that turn these rules into build errors. Read when adding or checking a boundary.

The sources behind each rule, the points where sources disagree and the version history are in README.md. It is written for people maintaining this skill; do not load it to apply the skill.
