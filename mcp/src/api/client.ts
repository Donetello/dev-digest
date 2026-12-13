import { z } from 'zod';
import { logError, logInfo } from '../log.js';
import { ApiError } from './errors.js';
import {
  AgentItem,
  ApiErrorBody,
  BlastView,
  ConventionList,
  PullItem,
  PullRef,
  RepoItem,
  RunResult,
  StartReviewResponse,
} from './schemas.js';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  apiUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

const LONG_TIMEOUT_MS = 30_000; // GET /repos/:id/pulls and GET /pulls/:id sync with GitHub
const CANCEL_TIMEOUT_MS = 5_000;
const UuidSchema = z.string().uuid();

interface RequestOptions {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  timeoutMs: number;
}

/** Thin typed HTTP client of the DevDigest REST API. Sends no Origin header. */
export class ApiClient {
  private readonly apiUrl: string;
  private readonly doFetch: FetchLike;
  private readonly timeoutMs: number;

  constructor(o: ApiClientOptions) {
    this.apiUrl = o.apiUrl;
    this.doFetch = o.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = o.timeoutMs ?? 15_000;
  }

  listAgents(): Promise<AgentItem[]> {
    return this.get('/agents', z.array(AgentItem));
  }

  listRepos(): Promise<RepoItem[]> {
    return this.get('/repos', z.array(RepoItem));
  }

  async listPulls(repoId: string): Promise<PullItem[]> {
    return this.get(`/repos/${this.id(repoId, 'GET')}/pulls`, z.array(PullItem), LONG_TIMEOUT_MS);
  }

  /** Read-only lookup of one stored PR by number: no GitHub sync, no writes. 404 when the PR is not stored. */
  async findPull(repoId: string, number: number): Promise<PullRef> {
    const id = this.id(repoId, 'GET');
    if (!Number.isInteger(number) || number < 1) {
      throw new ApiError('bad_request', 'Invalid PR number: expected a positive integer.', {
        method: 'GET',
        path: '(invalid number)',
      });
    }
    return this.get(`/repos/${id}/pulls/${number}`, PullRef);
  }

  async getBlast(prId: string): Promise<BlastView> {
    return this.get(`/pulls/${this.id(prId, 'GET')}/blast`, BlastView);
  }

  /** Makes the server store the PR details (patches) as the UI does; the body is read and discarded. */
  async preparePull(prId: string): Promise<void> {
    await this.get(`/pulls/${this.id(prId, 'GET')}`, z.unknown(), LONG_TIMEOUT_MS);
  }

  async startReview(prId: string, agentId: string): Promise<StartReviewResponse> {
    return this.request(
      { method: 'POST', path: `/pulls/${this.id(prId, 'POST')}/review`, body: { agentId }, timeoutMs: this.timeoutMs },
      StartReviewResponse,
    );
  }

  async getRunResult(runId: string): Promise<RunResult> {
    return this.get(`/runs/${this.id(runId, 'GET')}/result`, RunResult);
  }

  async cancelRun(runId: string): Promise<void> {
    await this.request(
      { method: 'POST', path: `/runs/${this.id(runId, 'POST')}/cancel`, timeoutMs: CANCEL_TIMEOUT_MS },
      z.unknown(),
    );
  }

  async listConventions(repoId: string): Promise<ConventionList> {
    return this.get(`/repos/${this.id(repoId, 'GET')}/conventions`, ConventionList);
  }

  private get<T extends z.ZodTypeAny>(path: string, schema: T, timeoutMs = this.timeoutMs): Promise<z.infer<T>> {
    return this.request({ method: 'GET', path, timeoutMs }, schema);
  }

  /** A path parameter is only ever a UUID; anything else never reaches the network. */
  private id(value: string, method: string): string {
    if (!UuidSchema.safeParse(value).success) {
      throw new ApiError('bad_request', 'Invalid id: expected a UUID.', { method, path: '(invalid id)' });
    }
    return value;
  }

  private async request<T extends z.ZodTypeAny>(o: RequestOptions, schema: T): Promise<z.infer<T>> {
    const { method, path } = o;
    const headers: Record<string, string> = { accept: 'application/json' };
    const init: RequestInit = { method, headers, signal: AbortSignal.timeout(o.timeoutMs) };
    if (o.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(o.body);
    }
    let res: Response;
    try {
      res = await this.doFetch(`${this.apiUrl}${path}`, init);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      const kind = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable';
      logError(`${method} ${path} ${kind}`);
      throw new ApiError(kind, `${method} ${path} ${kind}`, { method, path, timeoutMs: o.timeoutMs });
    }
    logInfo(`${method} ${path}`, { status: res.status });
    if (!res.ok) throw await this.toError(res, method, path);
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      // an empty body is fine for endpoints whose answer is discarded
      json = undefined;
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      throw new ApiError('bad_response', `Unexpected response from ${method} ${path}`, { method, path, status: res.status });
    }
    return parsed.data;
  }

  private async toError(res: Response, method: string, path: string): Promise<ApiError> {
    let code: string | undefined;
    let message = `${method} ${path} failed with status ${res.status}`;
    try {
      const body = ApiErrorBody.safeParse(await res.json());
      if (body.success) {
        code = body.data.error.code;
        message = body.data.error.message;
      }
    } catch {
      // keep the generic message
    }
    const detail = { method, path, status: res.status, ...(code ? { code } : {}) };
    if (res.status === 404) return new ApiError('not_found', message, detail);
    if (res.status === 429) {
      const raw = Number(res.headers.get('retry-after'));
      return new ApiError('rate_limited', message, {
        ...detail,
        ...(Number.isFinite(raw) && raw > 0 ? { retryAfterSeconds: Math.ceil(raw) } : {}),
      });
    }
    if (res.status === 403 && code === 'forbidden_host') return new ApiError('forbidden_host', message, detail);
    if (res.status === 400 || res.status === 409 || res.status === 422 || res.status === 403) {
      return new ApiError('bad_request', message, detail);
    }
    return new ApiError('server_error', message, detail);
  }
}
