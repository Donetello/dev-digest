/** HttpUrlFetcher against a real local HTTP server: body, limits, errors, timeout. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpUrlFetcher } from '../src/adapters/http/url-fetcher.js';

let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    switch (req.url) {
      case '/skill.md':
        res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' });
        res.end('# Skill\n');
        return;
      case '/moved':
        res.writeHead(302, { location: '/skill.md' });
        res.end();
        return;
      case '/declared-big':
        res.writeHead(200, { 'content-length': '5000' });
        res.end('x'.repeat(5000));
        return;
      case '/streamed-big': {
        // No content-length: the cap must hold while reading.
        res.writeHead(200, { 'content-type': 'text/plain' });
        const chunk = 'y'.repeat(1000);
        let sent = 0;
        const timer = setInterval(() => {
          if (sent >= 50 || res.destroyed) {
            clearInterval(timer);
            res.end();
            return;
          }
          res.write(chunk);
          sent += 1;
        }, 1);
        return;
      }
      case '/slow':
        return; // never answers
      default:
        res.writeHead(404);
        res.end('nope');
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

const fetcher = new HttpUrlFetcher();
const opts = { maxBytes: 2000, timeoutMs: 2000 };

describe('HttpUrlFetcher', () => {
  it('returns the body and content type, following redirects', async () => {
    const res = await fetcher.fetch(`${base}/moved`, opts);
    expect(res).toEqual({ ok: true, bytes: Buffer.from('# Skill\n'), contentType: 'text/markdown; charset=utf-8' });
  });

  it('refuses a body declared larger than the cap', async () => {
    expect(await fetcher.fetch(`${base}/declared-big`, opts)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('stops reading a streamed body once it passes the cap', async () => {
    expect(await fetcher.fetch(`${base}/streamed-big`, opts)).toEqual({ ok: false, reason: 'too_large' });
  });

  it('reports a non-2xx status', async () => {
    expect(await fetcher.fetch(`${base}/missing`, opts)).toEqual({ ok: false, reason: 'http_error', status: 404 });
  });

  it('gives up after the timeout', async () => {
    expect(await fetcher.fetch(`${base}/slow`, { maxBytes: 2000, timeoutMs: 200 })).toEqual({
      ok: false,
      reason: 'timeout',
    });
  });

  it('reports a connection failure as network', async () => {
    // Port 9 (discard) on loopback is closed on a dev machine: connection refused.
    expect(await fetcher.fetch('http://127.0.0.1:9/skill.md', opts)).toEqual({ ok: false, reason: 'network' });
  });
});
