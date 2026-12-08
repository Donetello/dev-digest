# Placement: folders, constants, utilities, naming

Rules marked **(default)** are this skill's own synthesis where sources disagree or are silent; an existing project convention overrides them. Sources for every statement are in [../README.md](../README.md).

## Contents

- Structure grows in stages
- Feature folders
- Feature-Sliced Design
- Promotion rule
- Constants
- `lib`, `utils`, `helpers`
- Types
- Barrel files
- Naming, exports, imports

## Structure grows in stages

Neither react.dev nor Next.js recommends a folder structure. The only React-team guidance (legacy FAQ) is: group by feature/route or by file type, keep related files together, stay within three or four levels of nesting, and do not spend long choosing.

Community guidance describes growth stages, each adopted only when the previous one hurts:

1. One file.
2. Several files.
3. A folder per component, holding its test, styles, constants and helpers.
4. Technical folders: `components/`, `hooks/`, `utils/`.
5. Feature folders: `features/<feature>/`.

Do not jump stages. A ten-file app with `features/` and `shared/` layers is over-structured; a two-hundred-file app sorted only by file type is under-structured.

## Feature folders

The common end state for a growing single app:

```
src/
  app/           routes, providers, app-level composition
  components/    shared UI used by two or more features
  config/        env, global configuration
  features/
    <feature>/   only the subfolders it needs:
      api/  components/  hooks/  stores/  types/  utils/
  hooks/         shared hooks
  lib/           configured third-party libraries
  types/         shared types
  utils/         shared generic functions
```

- A feature is a domain area of the product (billing, comments), not a single widget and not a technical concern.
- Features do not import each other. Pages or the app layer compose them.
- A feature has only the subfolders it actually uses.

## Feature-Sliced Design

Use FSD only when the project already uses it or the team has chosen it; the methodology itself says not to switch while the current architecture works.

- Layers, top to bottom: `app`, `pages`, `widgets`, `features`, `entities`, `shared`. The `processes` layer is deprecated.
- A module may import only from layers strictly below its own.
- Layers (except `app` and `shared`) are divided into slices by business domain; slices on the same layer do not import each other.
- Slices are divided into segments named by purpose: `ui`, `api`, `model`, `lib`, `config`. FSD discourages technical names such as `components`, `hooks`, `types`.
- Each slice exposes an explicit public API (`index.ts`); `export *` is not allowed.
- The one sanctioned cross-import is the `@x` notation between entities (`entities/song/@x/artist.ts`).
- In FSD a "feature" is a reusable user interaction, narrower than a feature folder above. Not everything needs to be a feature; start with pages.
- With Next.js: the Next `app/` folder holds only re-exports, FSD layers live in `src/`, and FSD's `app` and `pages` are renamed (`_app`, `_pages`) to avoid clashing with Next's folders. Server-only public API goes in a separate `index.server.ts`.

## Promotion rule

- Shared components live in the shared components folder; feature components in the feature.
- A utility, hook or component becomes shared when two or more features need it today.
- Do not extract "just in case"; prefer duplication over a wrong abstraction.
- No source gives a numeric threshold (file count, team size) for moving between structures. Do not invent one.

## Constants

Scope decides the location:

| Scope | Location |
|---|---|
| Used in one file | Top of that file |
| One component or one feature | `constants.ts` in that folder |
| Several features | A shared module named for what it holds: `routes`, `query-keys`, `config` **(default)** |
| Environment variables | One validated env module; with a Next.js data access layer, only that layer reads `process.env` |

- Avoid one global constants file that grows without bound **(default)**; some authors do keep a single `src/constants.ts`, so follow it if the project has one.
- A lookup table (`status -> label`, `type -> color`) is a constant: it lives with the component or feature that renders it and moves to shared only with a second consumer.
- For enumerable values, a `const` object with `as const` and a derived union type can replace a TypeScript `enum`. Follow the project's existing choice.
- No source regulates the casing of constant names. Follow the project.

## `lib`, `utils`, `helpers`

There is no canonical meaning. Sources use the words differently: some separate project-specific "helpers" from generic "utils"; some reserve `lib` for wrapped third-party libraries; FSD treats `shared/lib` as focused internal libraries and forbids using it as a dump. Next.js calls `components` and `lib` generic placeholders with no framework meaning.

Working vocabulary **(default)**:

| Folder | Holds | Example |
|---|---|---|
| `lib/` | Adapters and configured instances of third-party dependencies | `lib/api-client.ts`, `lib/query-client.ts` |
| `utils/` | Generic pure functions; no React, no domain imports; grouped by topic | `utils/format/date-time.ts` |
| Feature `utils/` or `helpers.ts` | Domain-specific helpers | `features/cart/utils/price.ts` |

Keeping it from becoming a junk drawer:

- Nothing enters shared `utils/` until a second feature uses it.
- A function whose name contains a domain word belongs to that domain's feature.
- A function that calls hooks is a hook; it goes with hooks.
- Group by topic in separate files; do not grow one `utils.ts`.
- In Next.js, split by environment. One server-only helper in a shared file makes every client import of that file risky, and `server-only` cannot guard a mixed file.

## Types

- Types live beside the code they describe: props types in the component file, API types in the API layer, feature types in the feature.
- A shared `types/` folder is for types two or more features need.
- Types derived from a schema (for example Zod) live with the schema.

## Barrel files

Several current sources advise against barrels in application code because they pull whole module graphs into every importer and hide circular dependencies. FSD requires an explicit public API per slice. Some authors keep a small `index.ts` per component folder and consider the cost minor.

**(default)**:

- No catch-all barrels (`components/index.ts`, `utils/index.ts`, `hooks/index.ts`).
- Never `export *`.
- If the project uses a public-API index per feature or component folder, keep exactly one per folder with explicit named exports, and import through it from outside while using relative paths inside.
- In Next.js, keep server-only exports in a separate index so a server module cannot leak into a client bundle through the barrel.
- If the project already has per-component `index.ts` files, keep the pattern consistent rather than mixing styles.

## Naming, exports, imports

- **Files and folders:** kebab-case is the most common current convention and avoids case-sensitivity problems across operating systems; PascalCase component files are also widespread. Follow the project; kebab-case only for new projects **(default)**.
- **Identifiers:** PascalCase components, `useX` hooks, camelCase functions.
- **Next.js reserved names** keep their framework spelling: `page`, `layout`, `loading`, `error`, `not-found`, `route`, `default`, `template`, `_private`, `(group)`, `[param]`, `@slot`.
- **Exports:** named exports **(default)**; default exports where the framework expects them.
- **One exported component per file** **(default)**; small private sub-components may share the file.
- **Imports:** one alias (`@/*` -> `./src/*`), relative inside a feature or component folder, alias across modules **(default)**.
- **Colocation:** tests, styles and stories sit beside their component.
