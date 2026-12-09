import { deflateRawSync, crc32 } from 'node:zlib';

export interface BuildZipEntry {
  name: string;
  data: Buffer | string;
  /** 0 = stored, 8 = deflate. Other values are written as-is (data stored raw). */
  method?: number;
  /** Overrides the uncompressed size written in the headers. */
  declaredSize?: number;
  /** Sets general purpose flag bit 0. */
  encrypted?: boolean;
  /** Writes bytes that are not valid deflate data (method 8). */
  corrupt?: boolean;
}

/** Test-only zip writer: local headers + central directory + EOCD. */
export function buildZip(entries: BuildZipEntry[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8');
    const method = e.corrupt ? 8 : (e.method ?? 8);
    let payload: Buffer;
    if (e.corrupt) payload = Buffer.alloc(16, 0xff);
    else if (method === 8) payload = deflateRawSync(raw);
    else payload = raw;
    const flags = e.encrypted ? 1 : 0;
    const crc = crc32(raw) >>> 0;
    const size = e.declaredSize ?? raw.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + payload.length;
  }

  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}
