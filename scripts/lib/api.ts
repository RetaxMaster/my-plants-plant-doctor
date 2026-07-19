import { type DoctorContext } from './context.js';

export type FetchImpl = typeof fetch;

// A non-2xx from the API. Carries the parsed body VERBATIM so a tool can print the API's own typed error
// (e.g. { message: 'PROGRESS has a fixed weekly cadence' }) instead of masking it (spec §4.5, §8).
export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly body: unknown, readonly path: string) {
    super(`API ${status} on ${path}: ${typeof body === 'string' ? body : JSON.stringify(body)}`);
    this.name = 'ApiRequestError';
  }
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

export interface ApiClient {
  getJson<T = unknown>(path: string): Promise<T>;
  postJson<T = unknown>(path: string, body: unknown): Promise<T>;
}

// Thin client: base URL + scoped Bearer token from the injected context. Never hardcodes a URL or a
// credential (spec §9). `fetchImpl` is injectable so tests run without a network.
export function createApiClient(ctx: DoctorContext, fetchImpl: FetchImpl = fetch): ApiClient {
  const base = ctx.apiBaseUrl.replace(/\/$/, '');
  const auth = { Authorization: `Bearer ${ctx.apiToken}` };

  async function request<T>(path: string, init: RequestInit): Promise<T> {
    const res = await fetchImpl(`${base}${path}`, init);
    const body = await readBody(res);
    if (!res.ok) throw new ApiRequestError(res.status, body, path);
    return body as T;
  }

  return {
    getJson: (path) => request(path, { method: 'GET', headers: { ...auth } }),
    // The doctor's ONLY write call is the proposal mediator (spec §5.1): a doctor token is 403 on every
    // domain-mutating endpoint, so there is deliberately no put/patch/delete method to reach for.
    postJson: (path, body) =>
      request(path, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  };
}
