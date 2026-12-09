import { inflateRawSync } from 'node:zlib';

/**
 * Minimal in-memory zip reader. Pure: works on a Buffer, never touches the
 * filesystem, and decompresses only the one entry the caller asks for.
 * Entry names are untrusted data and must never be used as filesystem paths.
 */

export type ZipErrorReason = 'not_a_zip' | 'unsupported_zip' | 'encrypted' | 'entry_too_large';

export class ZipError extends Error {
  constructor(public readonly reason: ZipErrorReason) {
    super(reason);
    this.name = 'ZipError';
  }
}

export type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
  encrypted: boolean;
  isDir: boolean;
};

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;
const EOCD_MIN = 22;
const CEN_FIXED = 46;
const LOC_FIXED = 30;
const MAX_COMMENT = 0xffff;

export function listZipEntries(buf: Buffer): ZipEntry[] {
  if (buf.length < EOCD_MIN) throw new ZipError('not_a_zip');

  let eocd = -1;
  const lowest = Math.max(0, buf.length - EOCD_MIN - MAX_COMMENT);
  for (let i = buf.length - EOCD_MIN; i >= lowest; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new ZipError('not_a_zip');

  const disk = buf.readUInt16LE(eocd + 4);
  const cdDisk = buf.readUInt16LE(eocd + 6);
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (disk !== 0 || cdDisk !== 0) throw new ZipError('unsupported_zip');
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw new ZipError('unsupported_zip');
  }
  if (cdOffset + cdSize > eocd) throw new ZipError('not_a_zip');

  const entries: ZipEntry[] = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    if (p + CEN_FIXED > buf.length || buf.readUInt32LE(p) !== CEN_SIG) throw new ZipError('not_a_zip');
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const next = p + CEN_FIXED + nameLen + extraLen + commentLen;
    if (next > buf.length) throw new ZipError('not_a_zip');
    if (compressedSize === 0xffffffff || size === 0xffffffff || offset === 0xffffffff) {
      throw new ZipError('unsupported_zip');
    }
    const name = buf.toString('utf8', p + CEN_FIXED, p + CEN_FIXED + nameLen);
    entries.push({
      name,
      method,
      compressedSize,
      size,
      offset,
      encrypted: (flags & 1) !== 0,
      isDir: name.endsWith('/'),
    });
    p = next;
  }
  return entries;
}

export function readZipEntry(buf: Buffer, entry: ZipEntry, maxBytes: number): Buffer {
  if (entry.encrypted) throw new ZipError('encrypted');
  if (entry.size > maxBytes) throw new ZipError('entry_too_large');
  if (entry.method !== 0 && entry.method !== 8) throw new ZipError('unsupported_zip');

  const o = entry.offset;
  if (o + LOC_FIXED > buf.length || buf.readUInt32LE(o) !== LOC_SIG) throw new ZipError('not_a_zip');
  const start = o + LOC_FIXED + buf.readUInt16LE(o + 26) + buf.readUInt16LE(o + 28);
  const end = start + entry.compressedSize;
  if (end > buf.length) throw new ZipError('not_a_zip');
  const data = buf.subarray(start, end);

  if (entry.method === 0) {
    if (data.length > maxBytes) throw new ZipError('entry_too_large');
    return Buffer.from(data);
  }
  try {
    return inflateRawSync(data, { maxOutputLength: maxBytes });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') {
      throw new ZipError('entry_too_large');
    }
    throw new ZipError('not_a_zip');
  }
}
