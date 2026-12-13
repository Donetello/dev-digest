import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.js';
import { logError, logInfo } from '../src/log.js';

describe('loadConfig', () => {
  it('uses the defaults without variables', () => {
    expect(loadConfig({})).toEqual({ apiUrl: 'http://127.0.0.1:3001', runTimeoutMs: 600000 });
  });

  it('strips the trailing slash', () => {
    expect(loadConfig({ DEVDIGEST_API_URL: 'http://127.0.0.1:3101/' }).apiUrl).toBe('http://127.0.0.1:3101');
  });

  it.each(['ftp://x', 'not a url'])('rejects the URL %s naming the variable', (url) => {
    expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(ConfigError);
    expect(() => loadConfig({ DEVDIGEST_API_URL: url })).toThrow(/DEVDIGEST_API_URL/);
  });

  it('accepts a timeout in range', () => {
    expect(loadConfig({ DEVDIGEST_MCP_RUN_TIMEOUT_MS: '30000' }).runTimeoutMs).toBe(30000);
  });

  it.each(['abc', '5000', '99999999'])('rejects the timeout %s naming the variable', (v) => {
    expect(() => loadConfig({ DEVDIGEST_MCP_RUN_TIMEOUT_MS: v })).toThrow(/DEVDIGEST_MCP_RUN_TIMEOUT_MS/);
  });
});

describe('log', () => {
  afterEach(() => vi.restoreAllMocks());

  it('writes to stderr and never to stdout', () => {
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    logError('boom', { status: 500 });
    logInfo('hello');
    expect(err).toHaveBeenCalledTimes(2);
    expect(out).not.toHaveBeenCalled();
  });
});
