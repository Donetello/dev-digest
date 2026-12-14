// ESLint (flat config) for @devdigest/api.
//
// Besides TypeScript basics, this turns the layering from server/CLAUDE.md into
// build errors:
//   platform / adapters / db  -x->  modules      (infrastructure never imports features)
//   platform / adapters / db  -x->  container.ts, app.ts, server.ts
//                                                (… nor the composition root, which imports them)
//   modules/<a>               -x->  modules/<b>  (features talk through the DI container
//                                                 or modules/_shared, not to each other)
//   modules                   -x->  adapters     (features get adapters from the DI container;
//                                                 port types live in platform/ports.ts)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import tseslint from 'typescript-eslint';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import globals from 'globals';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Feature modules = every folder under src/modules except the shared one. */
const FEATURES = readdirSync(path.join(root, 'src/modules'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== '_shared')
  .map((d) => d.name);

const infraZone = {
  target: ['./src/platform', './src/adapters', './src/db'],
  from: './src/modules',
  message: 'platform/, adapters/ and db/ must not import feature modules.',
};
const compositionRootZone = {
  target: ['./src/platform', './src/adapters', './src/db'],
  from: ['./src/container.ts', './src/app.ts', './src/server.ts'],
  message: 'platform/, adapters/ and db/ must not import the composition root (container.ts, app.ts, server.ts).',
};
const adaptersZone = {
  target: './src/modules',
  from: './src/adapters',
  message:
    'A feature module must not import an adapter. Take it from the DI container; port types are in platform/ports.ts.',
};
const siblingZones = FEATURES.map((name) => ({
  target: `./src/modules/${name}`,
  from: './src/modules',
  except: [`./${name}`, './_shared'],
  message: 'A feature module must not import a sibling module. Use the DI container or modules/_shared.',
}));

const restrictedPaths = (zones) => ['error', { basePath: root, zones }];

export default tseslint.config(
  // clones/ holds the repositories users add to DevDigest: not our code.
  { ignores: ['dist/**', 'node_modules/**', 'clones/**', 'src/vendor/**', 'src/db/migrations/**', '*.config.*'] },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'test/**/*.ts'],
    languageOptions: { globals: { ...globals.node } },
    plugins: { 'import-x': importX },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: path.join(root, 'tsconfig.json') })],
    },
    rules: {
      'import-x/no-restricted-paths': restrictedPaths([
        infraZone,
        compositionRootZone,
        adaptersZone,
        ...siblingZones,
      ]),
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
    },
  },
);
