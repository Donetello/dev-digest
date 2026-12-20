import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const serverCopy = fileURLToPath(
  new URL('../src/vendor/shared/contracts/eval.ts', import.meta.url),
);
const clientCopy = fileURLToPath(
  new URL('../../client/src/vendor/shared/contracts/eval.ts', import.meta.url),
);

const read = (path: string): string => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const differs = (a: string, b: string): boolean => a !== b;

describe('contracts/eval.ts is identical in both vendor/shared copies (AC-81)', () => {
  it('server and client copies have the same text', () => {
    expect(differs(read(serverCopy), read(clientCopy))).toBe(false);
  });

  it('the comparison helper reports a changed field name', () => {
    const original = read(serverCopy);
    const changed = original.replace('input_diff', 'input_diff_renamed');
    expect(changed).not.toBe(original);
    expect(differs(original, changed)).toBe(true);
  });
});
