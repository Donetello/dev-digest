// ESLint (flat config) for @devdigest/web.
//
// Two jobs:
//  1. React/Next correctness: rules of hooks, Next.js checks, TypeScript basics.
//  2. Module boundaries (client/CLAUDE.md conventions) as build errors, so the
//     structure does not erode: shared code never imports routes, and a route
//     never reaches into another route's private files.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import next from '@next/eslint-plugin-next';
import importX from 'eslint-plugin-import-x';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import globals from 'globals';

const root = path.dirname(fileURLToPath(import.meta.url));

/** Top-level route folders under src/app. Add a new one here when you add a route. */
const ROUTES = ['agent-performance', 'agents', 'ci-runs', 'eval', 'onboarding', 'repos', 'settings', 'skills'];

const boundaryZones = [
  // Shared code (lib, components, i18n) must not depend on routes.
  {
    target: ['./src/lib', './src/components', './src/i18n'],
    from: './src/app',
    message: 'Shared code must not import from src/app. Move the shared piece down into lib/ or components/.',
  },
  // A route's files are private to it: no imports between top-level routes.
  ...ROUTES.map((route) => ({
    target: `./src/app/${route}`,
    from: './src/app',
    except: [`./${route}`],
    message:
      'Do not import another route\'s files. Promote the shared piece to src/components or src/lib.',
  })),
];

export default tseslint.config(
  {
    ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts', 'src/vendor/**', '*.config.mjs', '*.config.ts'],
  },
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, '@next/next': next, 'import-x': importX },
    settings: {
      'import-x/resolver-next': [createTypeScriptImportResolver({ project: path.join(root, 'tsconfig.json') })],
    },
    rules: {
      ...next.configs.recommended.rules,
      ...next.configs['core-web-vitals'].rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'import-x/no-restricted-paths': ['error', { basePath: root, zones: boundaryZones }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
    },
  },
);
