/**
 * A `fetch` that lets exactly ONE request through (AC-34): the first call goes
 * to `base` with `redirect: 'error'` (a redirect would be a second request to
 * another address), every further call is refused before it reaches the network.
 * Whatever the SDK or a retry layer does, one generation is one request.
 */
export function singleDispatch(base: typeof fetch): { fetch: typeof fetch; requests(): number } {
  let sent = 0;
  const guarded = ((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (sent >= 1) return Promise.reject(new Error('A second model request was refused'));
    sent += 1;
    return base(input, { ...init, redirect: 'error' });
  }) as typeof fetch;
  return { fetch: guarded, requests: () => sent };
}
