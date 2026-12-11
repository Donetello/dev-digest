/** A fake `fetch` for the DevDigest API: a table `"METHOD /path"` → answer | function(call number) → answer, plus a call log. */

export interface FakeReply {
  status?: number;
  json?: unknown;
  headers?: Record<string, string>;
  /** Reject the fetch (network failure) instead of answering. */
  reject?: Error;
  /** Never answer until the request is aborted (timeout tests). */
  hang?: boolean;
}

export type FakeRoute = FakeReply | ((callNo: number, call: FakeCall) => FakeReply);

export interface FakeCall {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: string | undefined;
}

export interface FakeApi {
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
  calls: FakeCall[];
  /** "METHOD /path" of every call, in order. */
  log(): string[];
  count(key: string): number;
}

export function fakeApi(routes: Record<string, FakeRoute>): FakeApi {
  const calls: FakeCall[] = [];
  const counts = new Map<string, number>();
  const api: FakeApi = {
    calls,
    log: () => calls.map((c) => `${c.method} ${c.path}`),
    count: (key) => counts.get(key) ?? 0,
    fetch: async (input, init) => {
      const url = new URL(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      const path = url.pathname;
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries((init?.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
      const call: FakeCall = { method, path, headers, body: typeof init?.body === 'string' ? init.body : undefined };
      calls.push(call);
      const key = `${method} ${path}`;
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      const route = routes[key];
      if (!route) return new Response(JSON.stringify({ error: { code: 'not_found', message: `no route ${key}` } }), { status: 404 });
      const reply = typeof route === 'function' ? route(n, call) : route;
      if (reply.reject) throw reply.reject;
      if (reply.hang) {
        await new Promise<never>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')));
        });
      }
      return new Response(reply.json === undefined ? null : JSON.stringify(reply.json), {
        status: reply.status ?? 200,
        headers: { 'content-type': 'application/json', ...reply.headers },
      });
    },
  };
  return api;
}
