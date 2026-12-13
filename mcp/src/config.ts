export interface McpConfig {
  /** API base URL without a trailing '/'. */
  apiUrl: string;
  runTimeoutMs: number;
}

export const DEFAULT_API_URL = 'http://127.0.0.1:3001';
export const DEFAULT_RUN_TIMEOUT_MS = 600_000; // 10 min
const MIN_RUN_TIMEOUT_MS = 10_000;
const MAX_RUN_TIMEOUT_MS = 3_600_000;

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

function parseApiUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError(`DEVDIGEST_API_URL must be an http or https URL, e.g. ${DEFAULT_API_URL}; got "${raw.slice(0, 80)}".`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError(`DEVDIGEST_API_URL must use http or https, e.g. ${DEFAULT_API_URL}; got "${raw.slice(0, 80)}".`);
  }
  return raw.replace(/\/+$/, '');
}

function parseTimeout(raw: string): number {
  const n = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (!Number.isInteger(n) || n < MIN_RUN_TIMEOUT_MS || n > MAX_RUN_TIMEOUT_MS) {
    throw new ConfigError(
      `DEVDIGEST_MCP_RUN_TIMEOUT_MS must be an integer from ${MIN_RUN_TIMEOUT_MS} to ${MAX_RUN_TIMEOUT_MS} (milliseconds); got "${raw.slice(0, 40)}".`,
    );
  }
  return n;
}

/** DEVDIGEST_API_URL (http/https) and DEVDIGEST_MCP_RUN_TIMEOUT_MS (integer ms) → McpConfig; ConfigError names the variable. */
export function loadConfig(env: NodeJS.ProcessEnv): McpConfig {
  const rawUrl = env.DEVDIGEST_API_URL?.trim();
  const rawTimeout = env.DEVDIGEST_MCP_RUN_TIMEOUT_MS?.trim();
  return {
    apiUrl: parseApiUrl(rawUrl ? rawUrl : DEFAULT_API_URL),
    runTimeoutMs: rawTimeout ? parseTimeout(rawTimeout) : DEFAULT_RUN_TIMEOUT_MS,
  };
}
