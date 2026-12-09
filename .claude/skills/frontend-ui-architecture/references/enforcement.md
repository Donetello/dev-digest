# Enforcement: turning rules into build errors

A boundary that only exists in prose erodes. When introducing or relying on a boundary, check whether a tool already enforces it, and if not, propose one of the configs below. Adding a dependency or changing lint config is the user's decision: propose it, do not install silently.

Config snippets marked *(assembled)* were composed from documented options and must be checked against the tool's current docs before use. Sources are in [../README.md](../README.md).

## Contents

- Choosing a tool
- Make sure the linter actually runs
- `import/no-restricted-paths`
- `eslint-plugin-boundaries`
- Steiger (Feature-Sliced Design)
- dependency-cruiser
- Nx module boundaries
- File and folder naming
- Server/client leaks
- Biome
- Path alias
- Not verified

## Choosing a tool

| Project shape | Tool |
|---|---|
| One app with feature folders | `import/no-restricted-paths` (simple; one zone per feature) or `eslint-plugin-boundaries` (pattern-based) |
| Feature-Sliced Design | Steiger |
| Monorepo | Nx `enforce-module-boundaries` with project tags |
| Graph checks in CI: cycles, orphans, cross-feature | dependency-cruiser |
| File and folder naming | `eslint-plugin-check-file` |
| Server code leaking to the client | `import 'server-only'` |

## Make sure the linter actually runs

Since Next.js 16, `next lint` is removed and `next build` no longer runs linting. An ESLint-based boundary is only real if a separate `lint` script runs in CI. Verify this before claiming a boundary is enforced.

## `import/no-restricted-paths`

One-way flow `shared -> features -> app` and no cross-feature imports, as used by bulletproof-react *(assembled)*:

```js
'import/no-restricted-paths': ['error', { zones: [
  // no cross-feature imports: one zone per feature
  { target: './src/features/auth', from: './src/features', except: ['./auth'] },
  { target: './src/features/comments', from: './src/features', except: ['./comments'] },
  // features do not import the app layer
  { target: './src/features', from: './src/app' },
  // shared code imports neither features nor app
  { target: ['./src/components', './src/hooks', './src/lib', './src/types', './src/utils'],
    from: ['./src/features', './src/app'] },
]}]
```

## `eslint-plugin-boundaries`

Classifies files into element types by path pattern, then applies allow/disallow policies. Presets: `recommended` (files outside defined elements are allowed; good for gradual adoption) and `strict`.

```js
import boundaries from 'eslint-plugin-boundaries';

export default [{
  plugins: { boundaries },
  settings: {
    'boundaries/elements': [
      { type: 'shared', pattern: 'src/(components|hooks|lib|utils|types|config)/*' },
      { type: 'feature', pattern: 'src/features/*' },
      { type: 'app', pattern: 'src/app/*' },
    ],
  },
  rules: {
    ...boundaries.configs.recommended.rules,
    'boundaries/dependencies': [2, {
      default: 'disallow',
      policies: [
        { from: { element: { type: 'feature' } }, allow: { to: { element: { type: 'shared' } } } },
        { from: { element: { type: 'app' } }, allow: { to: { element: { types: ['feature', 'shared'] } } } },
      ],
    }],
  },
}];
```

The rule shape follows the v7 quick start; the element patterns here are *(assembled)*.

## Steiger (Feature-Sliced Design)

Beta; APIs may change. `npm i -D steiger @feature-sliced/steiger-plugin`, then `npx steiger ./src`.

```js
import { defineConfig } from 'steiger';
import fsd from '@feature-sliced/steiger-plugin';

export default defineConfig([
  ...fsd.configs.recommended,
  { files: ['./src/shared/**'], rules: { 'fsd/public-api': 'off' } },
]);
```

Key rules: `fsd/forbidden-imports` (no imports from higher layers or across slices on one layer), `fsd/public-api`, `fsd/no-public-api-sidestep`, `fsd/insignificant-slice`, `fsd/excessive-slicing`, `fsd/segments-by-purpose`.

## dependency-cruiser

Tool-agnostic graph rules; capture groups from `from.path` can be reused in `to` *(assembled)*:

```json
{ "forbidden": [
  { "name": "no-cross-feature-imports", "severity": "error",
    "from": { "path": "^src/features/([^/]+)/" },
    "to": { "path": "^src/features/", "pathNot": "^src/features/$1/" } },
  { "name": "no-circular", "severity": "warn",
    "from": { "pathNot": "^node_modules" }, "to": { "circular": true } },
  { "name": "no-orphans", "severity": "warn", "from": { "orphan": true }, "to": {} }
] }
```

## Nx module boundaries

Projects carry tags (`"tags": ["scope:client"]`); the rule constrains which tags may depend on which.

```js
'@nx/enforce-module-boundaries': ['error', {
  allow: [],
  depConstraints: [
    { sourceTag: 'scope:client', onlyDependOnLibsWithTags: ['scope:shared', 'scope:client'] },
  ],
}]
```

## File and folder naming

`eslint-plugin-check-file`, as configured by bulletproof-react:

```js
'check-file/filename-naming-convention': ['error',
  { '**/*.{ts,tsx}': 'KEBAB_CASE' }, { ignoreMiddleExtensions: true }],
'check-file/folder-naming-convention': ['error',
  { 'src/**/!(__tests__)': 'KEBAB_CASE' }],
```

Use the case the project already has (`PASCAL_CASE` is also built in). How these rules treat App Router folder names such as `(group)`, `@slot` and `_private` was not confirmed; test on the real tree and add ignores if needed.

## Server/client leaks

`import 'server-only'` as the first line of a server module makes importing it from client code a build error. `import 'client-only'` does the reverse. In Next.js the packages do not have to be installed; install them if a lint rule complains about an undeclared dependency.

## Biome

- `style/useFilenamingConvention` - file naming (`"filenameCases": ["kebab-case"]`).
- `style/noRestrictedImports` - bans import specifiers by path or pattern; scoping to a folder needs `overrides`.
- `correctness/noPrivateImports` - honours JSDoc `@private` / `@package` on exports.

Biome had no layer-graph rule equivalent to `eslint-plugin-boundaries` in the pages read; pair it with dependency-cruiser or Steiger for layer rules.

## Path alias

```json
{ "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./src/*"] } } }
```

One alias rather than several. It shortens paths and restricts nothing.

## Not verified

- Other `eslint-plugin-boundaries` rule names in v7 beyond `boundaries/dependencies`.
- Biome rules for barrel files, import cycles or default exports.
- Lint rules for `'use client'` placement.
- The upstream `eslint-plugin-import` documentation page for `no-restricted-paths` (only bulletproof-react's usage was read).
