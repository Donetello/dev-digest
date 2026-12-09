import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FORBIDDEN = ['node:fs', 'fs', 'fs/promises', 'node:fs/promises', 'child_process', 'node:child_process', 'worker_threads', 'node:worker_threads', 'vm', 'node:vm'];
const FILES = ['../src/platform/zip-reader.ts', '../src/modules/skills/domain.ts', '../src/modules/skills/service.ts',
  '../src/modules/skills/routes.ts',
  '../src/modules/skills/community-catalog.ts',
  '../src/adapters/http/url-fetcher.ts',
];

/** Module specifiers this source imports or requires. */
function specifiers(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+['"]([^'"]+)['"]/g)) out.push(m[1]!);
  for (const m of src.matchAll(/(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g)) out.push(m[1]!);
  for (const m of src.matchAll(/\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/g)) out.push(m[1]!);
  return out;
}

describe('skill import isolation', () => {
  it.each(FILES)('%s imports no filesystem, process or vm modules', (rel) => {
    const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
    const found = specifiers(src);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((s) => FORBIDDEN.includes(s))).toEqual([]);
  });

  it('the detector sees forbidden imports', () => {
    expect(specifiers("import { x } from 'node:fs';\nconst y = require('child_process');")).toEqual(['node:fs', 'child_process']);
  });
});
