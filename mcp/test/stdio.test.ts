import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');

interface Outcome {
  code: number | null;
  stdout: string;
  stderr: string;
}

function run(env: Record<string, string>, lines: string[], endAfterMs?: number): Promise<Outcome> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['dist/index.js'], { cwd: ROOT, env: { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    child.on('error', reject);
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`process did not exit; stdout=${stdout}`));
    }, 15_000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    for (const l of lines) child.stdin.write(`${l}\n`);
    if (endAfterMs !== undefined) setTimeout(() => child.stdin.end(), endAfterMs);
  });
}

const msg = (o: object) => JSON.stringify({ jsonrpc: '2.0', ...o });

describe('stdio process', () => {
  it('speaks only JSON-RPC on stdout and exits 0 when stdin closes', async () => {
    const out = await run(
      { DEVDIGEST_API_URL: 'http://127.0.0.1:9' },
      [
        msg({ id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } } }),
        msg({ method: 'notifications/initialized' }),
        msg({ id: 2, method: 'tools/list' }),
        msg({ id: 3, method: 'tools/call', params: { name: 'list_agents', arguments: {} } }),
      ],
      1500,
    );
    expect(out.code).toBe(0);
    const lines = out.stdout.split('\n').filter((l) => l.trim());
    const parsed = lines.map((l) => JSON.parse(l) as { jsonrpc: string; id?: number; result?: Record<string, unknown> });
    expect(parsed.every((p) => p.jsonrpc === '2.0')).toBe(true);
    expect((parsed.find((p) => p.id === 2)?.result?.tools as unknown[]).length).toBe(5);
    const call = parsed.find((p) => p.id === 3)?.result as { isError?: boolean; content: { text: string }[] };
    expect(call.isError).toBe(true);
    expect(call.content[0]?.text).toContain('DevDigest API unreachable at http://127.0.0.1:9');
  }, 20_000);

  it.each([
    ['DEVDIGEST_API_URL', 'ftp://x'],
    ['DEVDIGEST_MCP_RUN_TIMEOUT_MS', 'abc'],
  ])('exits 1 with an empty stdout on a bad %s', async (name, value) => {
    const out = await run({ [name]: value }, []);
    expect(out.code).toBe(1);
    expect(out.stdout).toBe('');
    expect(out.stderr).toContain(name);
  }, 20_000);
});
