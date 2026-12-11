import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', 'src');

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

const files = walk(SRC)
  .filter((f) => f.endsWith('.ts'))
  .map((f) => ({ rel: relative(SRC, f).replace(/\\/g, '/'), text: readFileSync(f, 'utf8') }));

describe('source hygiene', () => {
  it('finds the sources', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it('never writes to stdout', () => {
    const bad = files.filter((f) => /console\.(log|info|debug)|process\.stdout/.test(f.text)).map((f) => f.rel);
    expect(bad).toEqual([]);
  });

  it('imports the MCP SDK only in server.ts and index.ts', () => {
    const using = files.filter((f) => f.text.includes('@modelcontextprotocol/')).map((f) => f.rel).sort();
    expect(using).toEqual(['index.ts', 'server.ts']);
  });

  it('imports nothing from the other packages', () => {
    const bad = files
      .filter((f) => /@devdigest\/|\.\.\/server|\.\.\/reviewer-core|\.\.\/client|drizzle|fastify|postgres/.test(f.text))
      .map((f) => f.rel);
    expect(bad).toEqual([]);
  });
});
