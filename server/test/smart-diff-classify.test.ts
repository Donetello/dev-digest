import { describe, it, expect } from 'vitest';
import { SmartDiffRole } from '@devdigest/shared';
import { classifyFile } from '../src/modules/reviews/domain.js';
import { SMART_DIFF_FALLBACK_ROLE, SMART_DIFF_ROLE_ORDER, SMART_DIFF_RULES } from '../src/modules/reviews/domain/smart-diff-rules.js';

/** Smart Diff — the deterministic file classifier: a table of path → role. */

const CASES: [path: string, role: SmartDiffRole][] = [
  // contested
  ['src/__tests__/__snapshots__/x.snap', 'boilerplate'],
  ['.claude/skills/security/SKILL.md', 'wiring'],
  ['e2e/README.md', 'tests'],
  // boilerplate (also above the index.ts barrel rule)
  ['pnpm-lock.yaml', 'boilerplate'],
  ['client/pnpm-lock.yaml', 'boilerplate'],
  ['yarn.lock', 'boilerplate'],
  ['Cargo.lock', 'boilerplate'],
  ['package-lock.json', 'boilerplate'],
  ['dist/index.js', 'boilerplate'],
  ['build/out.js', 'boilerplate'],
  ['client/dist/app.js', 'boilerplate'],
  ['server/build/x.js', 'boilerplate'],
  ['src/build/compiler.ts', 'boilerplate'], // accepted trade-off: a directory named `build` at any depth
  ['src/api.generated.ts', 'boilerplate'],
  ['public/app.min.js', 'boilerplate'],
  // tests (above wiring)
  ['server/test/reviews.it.test.ts', 'tests'],
  ['client/src/a/B.test.tsx', 'tests'],
  ['src/x.spec.ts', 'tests'],
  ['src/tests/helpers.ts', 'tests'],
  ['src/__tests__/a.ts', 'tests'],
  ['e2e/specs/flow.json', 'tests'],
  ['packages/x/e2e/a.ts', 'tests'],
  ['server/test/index.ts', 'tests'],
  // wiring
  ['server/src/modules/index.ts', 'wiring'],
  ['vitest.config.ts', 'wiring'],
  ['client/eslint.config.mjs', 'wiring'],
  ['client/tsconfig.json', 'wiring'],
  ['tsconfig.test.json', 'wiring'],
  ['.eslintrc.json', 'wiring'],
  ['.env.example', 'wiring'],
  ['docker-compose.yml', 'wiring'],
  ['.github/workflows/ci.yml', 'wiring'],
  ['packages/x/.github/workflows/ci.yml', 'wiring'],
  // docs
  ['README.md', 'docs'],
  ['server/CLAUDE.md', 'docs'],
  ['docs/arch.png', 'docs'],
  ['client/docs/a.png', 'docs'],
  ['CHANGELOG', 'docs'],
  ['LICENSE', 'docs'],
  // core (the fallback)
  ['src/app.ts', 'core'],
  ['src/indexer.ts', 'core'], // not `index.ts`
  ['src/contest.ts', 'core'], // not a test
  ['server/src/vendor/shared/contracts/brief.ts', 'core'],
];

describe('classifyFile', () => {
  it.each(CASES)('%s → %s', (path, role) => {
    expect(classifyFile(path)).toBe(role);
  });

  it('is case-sensitive and does not treat a pattern character in a path as a pattern', () => {
    expect(classifyFile('src/Dist/app.js')).toBe('core');
    expect(classifyFile('src/a+b(c).ts')).toBe('core');
  });
});

describe('Smart Diff constants', () => {
  it('the display order equals the contract order', () => {
    expect([...SMART_DIFF_ROLE_ORDER]).toEqual(SmartDiffRole.options);
  });

  it('every role except the fallback has a rule', () => {
    const ruled = new Set(SMART_DIFF_RULES.map((r) => r.role));
    for (const role of SmartDiffRole.options) {
      if (role !== SMART_DIFF_FALLBACK_ROLE) expect(ruled.has(role)).toBe(true);
    }
  });
});
