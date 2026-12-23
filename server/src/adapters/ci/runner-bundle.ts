import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { RunnerBundle } from '../../platform/ports.js';

/** `agent-runner/dist/index.cjs` of this checkout (built by `npm run build` in `agent-runner/`). */
const BUNDLE_URL = new URL('../../../../agent-runner/dist/index.cjs', import.meta.url);

export class FileRunnerBundle implements RunnerBundle {
  async read(): Promise<{ contents: string; sizeBytes: number; sha256: string } | null> {
    let bytes: Buffer;
    try {
      bytes = await readFile(BUNDLE_URL);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
    return {
      contents: bytes.toString('utf8'),
      sizeBytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }
}
