import { pathToFileURL } from 'node:url';

/**
 * Is the module at `moduleUrl` the script this process was started with?
 *
 * Used to guard CLI blocks (`pnpm db:migrate`, `pnpm db:seed`). Comparing
 * `import.meta.url` with a hand-built `file://${argv[1]}` is wrong on Windows
 * (`file:///D:/…` vs `file://D:\…`), where the block then silently never ran.
 */
export function isCliEntry(moduleUrl: string, argv1: string | undefined = process.argv[1]): boolean {
  if (!argv1) return false;
  return moduleUrl === pathToFileURL(argv1).href;
}
