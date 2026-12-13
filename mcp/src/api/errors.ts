export type ApiErrorKind =
  | 'unreachable'
  | 'timeout'
  | 'not_found'
  | 'rate_limited'
  | 'forbidden_host'
  | 'bad_request'
  | 'server_error'
  | 'bad_response';

export interface ApiErrorDetail {
  method: string;
  path: string;
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  timeoutMs?: number;
}

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly detail: ApiErrorDetail,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** One actionable sentence for the model. Server messages of not_found / bad_request pass through. */
export function describeApiError(err: ApiError, apiUrl: string): string {
  const d = err.detail;
  switch (err.kind) {
    case 'unreachable':
      return `DevDigest API unreachable at ${apiUrl}; start it with ./scripts/dev.sh, then retry.`;
    case 'timeout': {
      const s = d.timeoutMs !== undefined ? Math.round(d.timeoutMs / 1000) : 15;
      return `DevDigest API did not answer within ${s} s at ${apiUrl}; check that ./scripts/dev.sh is running, then retry.`;
    }
    case 'rate_limited':
      return `DevDigest API rate limit hit (review starts: 10 per minute). Wait ${d.retryAfterSeconds ?? 60} s, then retry.`;
    case 'forbidden_host':
      return 'DevDigest API rejected the host in DEVDIGEST_API_URL; use http://127.0.0.1:<port> or add the host to API_ALLOWED_HOSTS.';
    case 'server_error':
      return `DevDigest API error ${d.status ?? '?'} (${d.code ?? 'unknown'}); see the API log in the terminal running ./scripts/dev.sh.`;
    case 'bad_response':
      return `Unexpected response from ${d.method} ${d.path}; is DEVDIGEST_API_URL pointing at the DevDigest API (with GET /runs/:id/result)?`;
    case 'not_found':
    case 'bad_request':
      return err.message;
  }
}

export function isTransient(err: ApiError): boolean {
  return err.kind === 'unreachable' || err.kind === 'timeout' || err.kind === 'rate_limited' || err.kind === 'server_error';
}
