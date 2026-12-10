import type { SmartDiffRole } from '@devdigest/shared';

/**
 * Smart Diff classification rules (domain ring: data only, no imports but a type).
 * The single place for the patterns and the role order; `classifyFile` in ../domain.ts compiles them.
 */

// ---- Smart Diff ---------------------------------------------------------
// Glob semantics (see `classifyFile` in domain.ts, case-sensitive): a pattern
// WITHOUT '/' matches the file name on any depth; a pattern WITH '/' matches the
// whole path from the repository root. `**/` = zero or more directories, a
// trailing `/**` = anything inside, `*` = any characters except '/'.
// Directory patterns are written `**/dir/**`, so they match the directory as a
// whole path segment at any depth (owner decision 2026-12-10): `client/dist/a.js`
// is boilerplate, and so is `src/build/compiler.ts` (accepted trade-off).

/** Display order of the roles; equals `SmartDiffRole.options`. */
export const SMART_DIFF_ROLE_ORDER = ['core', 'tests', 'wiring', 'docs', 'boilerplate'] as const satisfies readonly SmartDiffRole[];

/** Order of CHECKING (not of display): the first rule that matches wins; no match → SMART_DIFF_FALLBACK_ROLE. */
export const SMART_DIFF_RULES: readonly { role: SmartDiffRole; patterns: readonly string[] }[] = [
  {
    role: 'boilerplate',
    patterns: [
      '*.lock',
      'pnpm-lock.yaml',
      'package-lock.json',
      'yarn.lock',
      '**/dist/**',
      '**/build/**',
      '**/__snapshots__/**',
      '*.snap',
      '*.generated.*',
      '*.min.js',
    ],
  },
  {
    role: 'tests',
    patterns: [
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/*.it.test.ts',
      '**/*.spec.ts',
      '**/test/**',
      '**/tests/**',
      '**/__tests__/**',
      '**/e2e/**',
    ],
  },
  {
    role: 'wiring',
    patterns: [
      'index.ts',
      'index.js',
      '*.config.*',
      'tsconfig*.json',
      '.eslintrc*',
      '.env*',
      'docker-compose*.yml',
      '**/.github/**',
      '**/.claude/**',
    ],
  },
  { role: 'docs', patterns: ['**/*.md', '**/docs/**', 'README*', 'CHANGELOG*', 'LICENSE'] },
];

export const SMART_DIFF_FALLBACK_ROLE: SmartDiffRole = 'core';
