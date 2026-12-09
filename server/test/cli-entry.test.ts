import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isCliEntry } from '../src/db/cli-entry.js';

/**
 * `pnpm db:migrate` / `db:seed` run their CLI block only when the module is the
 * process entry point. The check must hold on Windows too, where
 * `import.meta.url` is `file:///D:/…` and `process.argv[1]` is `D:\…`.
 */
describe('isCliEntry', () => {
  const entry = resolve('src/db/migrate.ts');

  it('is true when the module url is the script the process was started with', () => {
    expect(isCliEntry(pathToFileURL(entry).href, entry)).toBe(true);
  });

  it('is false for another module or a missing argv[1]', () => {
    expect(isCliEntry(pathToFileURL(resolve('src/db/seed.ts')).href, entry)).toBe(false);
    expect(isCliEntry(pathToFileURL(entry).href, undefined)).toBe(false);
  });
});
