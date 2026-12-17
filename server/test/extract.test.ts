import { describe, it, expect } from 'vitest';
import {
  extractSymbols,
  extractReferences,
  extractEndpoints,
  extractCrons,
} from '../src/platform/code-extract.js';

/**
 * A3 — unit tests for the enhanced TS/JS symbol/reference extractor (L04).
 * Pure (no DB/network) — the core of blast-radius accuracy.
 */
describe('extractSymbols', () => {
  it('finds functions, arrows, classes, methods, interfaces, types', () => {
    const src = `
export function rateLimit(req) { return true; }
const helper = (x) => x + 1;
export const compute = async (n: number) => n * 2;
export class Bucket {
  refill(now: number) { return now; }
  static make() { return new Bucket(); }
}
export interface Config { port: number }
export type Id = string;
`;
    const syms = extractSymbols(src);
    const names = syms.map((s) => s.name);
    expect(names).toContain('rateLimit');
    expect(names).toContain('helper');
    expect(names).toContain('compute');
    expect(names).toContain('Bucket');
    expect(names).toContain('refill'); // class method (bare)
    expect(names).toContain('Bucket.refill'); // class method (qualified)
    expect(names).toContain('Config');
    expect(names).toContain('Id');
    expect(syms.find((s) => s.name === 'Bucket')?.kind).toBe('class');
    expect(syms.find((s) => s.name === 'Config')?.kind).toBe('interface');
  });

  it('ignores keywords and comment lines', () => {
    const src = `
// function notReal(x) {}
/* class AlsoNot {} */
if (x) { doThing(); }
`;
    const syms = extractSymbols(src);
    expect(syms.map((s) => s.name)).not.toContain('notReal');
    expect(syms.map((s) => s.name)).not.toContain('AlsoNot');
    expect(syms.map((s) => s.name)).not.toContain('if');
  });
});

describe('extractReferences (downstream callers)', () => {
  it('finds call sites and excludes the declaration', () => {
    const caller = `
import { rateLimit } from './mw';
export function handler(req) {
  if (!rateLimit(req)) return 429;
  return 200;
}
`;
    const refs = extractReferences(caller, 'rateLimit');
    // exactly the call site on the if-line, NOT the import line
    expect(refs.length).toBe(1);
    expect(refs[0]!.line).toBe(4);
  });

  it('matches member calls, new, and JSX usage', () => {
    expect(extractReferences('obj.compute(1)', 'compute').length).toBe(1);
    expect(extractReferences('const b = new Bucket()', 'Bucket').length).toBe(1);
    expect(extractReferences('return <Widget id={1} />', 'Widget').length).toBe(1);
  });

  it('does not count the declaration line as a reference', () => {
    const decl = `export function rateLimit(req) { return true; }`;
    expect(extractReferences(decl, 'rateLimit').length).toBe(0);
  });

  it('ignores calls inside strings, also with escaped quotes, and keeps the code around them', () => {
    const src = [
      String.raw`const a = 'run(1) it\'s run(2)';`,
      String.raw`const b = "run(3) \\";`,
      String.raw`log('x', run(4), "y");`,
      String.raw`<p>don't {run(5)}</p>`,
    ].join('\n');
    expect(extractReferences(src, 'run').map((r) => r.line)).toEqual([3, 4]);
  });

  it('does not backtrack on escapes after an unclosed quote', () => {
    // The shape of an e-mail regex literal: one quote in a class, then many escapes.
    const line = `const re = /['${'\\w'.repeat(28)}/;`;
    const started = performance.now();
    extractReferences(line, 'run');
    // The time doubled with every escape: seconds at 28, forever on strapi's 131.
    expect(performance.now() - started).toBeLessThan(500);
  }, 60_000);

  it('stays linear on a long line of unclosed quotes (it runs on the API event loop)', () => {
    const started = performance.now();
    for (const quote of ["'", '"', '`']) {
      extractReferences(`${quote}\\`.repeat(200_000), 'run');
    }
    expect(performance.now() - started).toBeLessThan(2_000);
  }, 120_000);
});

describe('extractEndpoints / extractCrons', () => {
  it('detects fastify/express route registrations', () => {
    const src = `
app.get('/users', handler);
router.post("/users/:id", update);
app.get<{ Params: { id: string } }>('/pulls/:id/blast', blast);
`;
    const eps = extractEndpoints(src);
    expect(eps).toContain('GET /users');
    expect(eps).toContain('POST /users/:id');
    expect(eps).toContain('GET /pulls/:id/blast');
  });

  it('does not take reading an express setting for a route', () => {
    const src = `
  var etagFn = app.get('etag fn')
  var escape = app.get('json escape')
  var replacer = app.get('json replacer');
  var spaces = app.get('json spaces');
  var callback = this.req.query[app.get('jsonp callback name')];
  var trust = this.app.get('trust proxy fn');
`;
    expect(extractEndpoints(src)).toEqual([]);
  });

  it('finds the route after a setting read on the same line', () => {
    const src = `if (app.get('env') === 'test') app.get('/debug', handler);`;
    expect(extractEndpoints(src)).toEqual(['GET /debug']);
  });

  it('does not take a call inside a comment for a route', () => {
    const src = `
/**
 * The following example uses \`res.sendFile()\`:
 *
 *     app.get('/user/:uid/photos/:file', function(req, res){
 *       var uid = req.params.uid
 *     });
 */
/*
app.post('/block', handler);
*/
// app.put('/line', handler);
start(); // app.delete('/tail', handler);
// fastify.route({ method: 'GET', url: '/object' })
app.get('/real', handler); // the real one
`;
    expect(extractEndpoints(src)).toEqual(['GET /real']);
  });

  it('keeps wildcard, "/*" and prefixed-template paths', () => {
    const src = `
app.options('*', cors());
app.get('/*', spa);
app.get('/files/*', files); /* not a path */
app.get(\`\${prefix}/users\`, list);
app.get(\`/\${path}\`, one);
`;
    expect(extractEndpoints(src)).toEqual([
      'OPTIONS *',
      'GET /*',
      'GET /files/*',
      'GET ${prefix}/users',
      'GET /${path}',
    ]);
  });

  it('is not misled by comment marks or quotes inside strings and regexes', () => {
    const src = `
const home = 'http://localhost'; app.get('/after-url', handler);
const glob = 'src/*'; app.get('/after-glob', handler);
const quote = value.replace(/['"\`]/g, ''); app.get('/after-regex', handler);
const slashes = /\\/*/; app.get('/after-slashes', handler);
// don't stop here
app.get('/after-apostrophe', handler);
`;
    expect(extractEndpoints(src)).toEqual([
      'GET /after-url',
      'GET /after-glob',
      'GET /after-regex',
      'GET /after-slashes',
      'GET /after-apostrophe',
    ]);
  });

  it('drops a comment after a self-closing JSX tag', () => {
    const src = `const el = <Row value={x} />; // see app.get('/jsx', handler)`;
    expect(extractEndpoints(src)).toEqual([]);
  });

  it('stays linear on unclosed strings and regexes (it runs on the API event loop)', () => {
    const started = performance.now();
    for (const unit of [`'\\`, `"\\`, '`\\', '(/[', '/* ']) {
      extractEndpoints(unit.repeat(400_000 / unit.length));
    }
    // Milliseconds when linear; tens of seconds when every quote rescans the rest.
    expect(performance.now() - started).toBeLessThan(2_000);
  }, 120_000);

  it('applies the same path rule to route objects', () => {
    const src = `
fastify.route({ method: 'POST', url: '/orders', handler });
const call = { method: 'GET', url: 'https://example.com/a' };
`;
    expect(extractEndpoints(src)).toEqual(['POST /orders']);
  });

  it('detects cron expressions and background job kinds', () => {
    const src = `
cron.schedule('*/5 * * * *', poll);
jobs.register('poll_repo', handler);
`;
    const crons = extractCrons(src);
    expect(crons.some((c) => c.includes('*/5'))).toBe(true);
    expect(crons).toContain('job:poll_repo');
  });
});
