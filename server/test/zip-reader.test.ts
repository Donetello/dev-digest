import { describe, it, expect } from 'vitest';
import { listZipEntries, readZipEntry, ZipError } from '../src/platform/zip-reader.js';
import { buildZip } from './helpers/zip-builder.js';

const MB = 1024 * 1024;

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ZipError);
    return (e as ZipError).reason;
  }
  return undefined;
}

describe('zip-reader', () => {
  const skill = '# Skill\n\nhello мир\n';
  const sh = '#!/bin/sh\necho hi\n';
  const zip = () =>
    buildZip([
      { name: 'SKILL.md', data: skill, method: 8 },
      { name: 'run.sh', data: sh, method: 0 },
      { name: 'docs/', data: '', method: 0 },
    ]);

  it('lists names, sizes and dir flags', () => {
    const list = listZipEntries(zip());
    expect(list.map((e) => e.name)).toEqual(['SKILL.md', 'run.sh', 'docs/']);
    expect(list[0]!.size).toBe(Buffer.byteLength(skill));
    expect(list[0]!.method).toBe(8);
    expect(list[1]!.method).toBe(0);
    expect(list[1]!.size).toBe(sh.length);
    expect(list.map((e) => e.isDir)).toEqual([false, false, true]);
    expect(list.every((e) => !e.encrypted)).toBe(true);
  });

  it('reads stored and deflate entries byte-exact', () => {
    const buf = zip();
    const [a, b] = listZipEntries(buf);
    expect(readZipEntry(buf, a!, MB).toString('utf8')).toBe(skill);
    expect(readZipEntry(buf, b!, MB).toString('utf8')).toBe(sh);
  });

  it('rejects a zip bomb that lies about its size', () => {
    const buf = buildZip([{ name: 'SKILL.md', data: Buffer.alloc(50 * MB), declaredSize: 1024 }]);
    const [e] = listZipEntries(buf);
    expect(e!.size).toBe(1024);
    expect(reasonOf(() => readZipEntry(buf, e!, MB))).toBe('entry_too_large');
  });

  it('rejects declared size > maxBytes before inflating', () => {
    const buf = buildZip([{ name: 'a.md', data: 'x'.repeat(100) }]);
    const [e] = listZipEntries(buf);
    expect(reasonOf(() => readZipEntry(buf, e!, 50))).toBe('entry_too_large');
  });

  it('garbage is not_a_zip', () => {
    expect(reasonOf(() => listZipEntries(Buffer.from('hello')))).toBe('not_a_zip');
    expect(reasonOf(() => listZipEntries(Buffer.alloc(0)))).toBe('not_a_zip');
  });

  it('encrypted entry -> encrypted', () => {
    const buf = buildZip([{ name: 'a.md', data: 'x', encrypted: true }]);
    const [e] = listZipEntries(buf);
    expect(e!.encrypted).toBe(true);
    expect(reasonOf(() => readZipEntry(buf, e!, MB))).toBe('encrypted');
  });

  it('bzip2 method -> unsupported_zip', () => {
    const buf = buildZip([{ name: 'a.md', data: 'x', method: 12 }]);
    const [e] = listZipEntries(buf);
    expect(reasonOf(() => readZipEntry(buf, e!, MB))).toBe('unsupported_zip');
  });

  it('corrupt entry does not break listing or neighbours', () => {
    const buf = buildZip([
      { name: 'bad.md', data: 'x', corrupt: true },
      { name: 'ok.md', data: 'fine' },
    ]);
    const list = listZipEntries(buf);
    expect(list).toHaveLength(2);
    expect(readZipEntry(buf, list[1]!, MB).toString()).toBe('fine');
    expect(reasonOf(() => readZipEntry(buf, list[0]!, MB))).toBe('not_a_zip');
  });

  it('offsets pointing outside the buffer -> not_a_zip', () => {
    const buf = zip();
    const [e] = listZipEntries(buf);
    expect(reasonOf(() => readZipEntry(buf, { ...e!, offset: buf.length + 10 }, MB))).toBe('not_a_zip');
    const truncated = buf.subarray(0, 40);
    expect(reasonOf(() => listZipEntries(truncated))).toBe('not_a_zip');
  });

  it('zip64 markers and multi-disk -> unsupported_zip', () => {
    const z64 = zip();
    z64.writeUInt16LE(0xffff, z64.length - 22 + 10);
    expect(reasonOf(() => listZipEntries(z64))).toBe('unsupported_zip');
    const multi = zip();
    multi.writeUInt16LE(1, multi.length - 22 + 4);
    expect(reasonOf(() => listZipEntries(multi))).toBe('unsupported_zip');
  });
});
