import { describe, it, expect } from 'vitest';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';

const config = loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

describe('error envelope', () => {
  it('does not leak the text of an unexpected 500 to the client', async () => {
    const app = await buildApp({ config });
    app.get('/__boom', async () => {
      throw new Error('Failed query: select "secret_column" from "users"');
    });
    const res = await app.inject({ method: 'GET', url: '/__boom' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: 'internal_error', message: 'Internal error' } });
    await app.close();
  });

  it('keeps the message of a framework 4xx error', async () => {
    const app = await buildApp({ config });
    app.get('/__teapot', async () => {
      throw Object.assign(new Error('short and stout'), { statusCode: 418 });
    });
    const res = await app.inject({ method: 'GET', url: '/__teapot' });
    expect(res.statusCode).toBe(418);
    expect(res.json().error.message).toBe('short and stout');
    await app.close();
  });

  it('unknown routes use the same envelope (404 not_found)', async () => {
    const app = await buildApp({ config });
    const res = await app.inject({ method: 'GET', url: '/no-such-route' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
    await app.close();
  });
});
