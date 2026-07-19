import { describe, expect, it, vi } from 'vitest';
import { ApiRequestError, createApiClient } from './api.js';
import { type DoctorContext } from './context.js';

const ctx: DoctorContext = {
  plantId: 'p1', ownerId: 'o1', apiBaseUrl: 'http://api.test', apiToken: 'scoped-tok',
  sessionId: 's1', runId: 'r1', skipPermissions: false,
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

describe('createApiClient', () => {
  it('GETs with the base URL joined and the Bearer token attached', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    const client = createApiClient(ctx, fetchImpl);
    const out = await client.getJson('/plants/p1/care');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://api.test/plants/p1/care');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer scoped-tok');
    expect(init.method).toBe('GET');
    expect(out).toEqual({ ok: true });
  });

  it('PUTs a JSON body with content-type set', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, [{ task: 'WATER', intervalDays: 7 }]));
    const client = createApiClient(ctx, fetchImpl);
    await client.putJson('/plants/p1/frequency', { task: 'WATER', intervalDays: 7 });
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ task: 'WATER', intervalDays: 7 });
    expect((init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('PATCHes a JSON body (profile edit)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, { potType: 'terracotta' }));
    const client = createApiClient(ctx, fetchImpl);
    await client.patchJson('/plants/p1/profile', { potType: 'terracotta' });
    const [, init] = fetchImpl.mock.calls[0];
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ potType: 'terracotta' });
  });

  it('throws ApiRequestError carrying the API status + body VERBATIM on a non-2xx', async () => {
    // Use mockImplementation (NOT mockResolvedValue) so EACH call gets a FRESH Response — a Response body can
    // only be read once, so a shared instance would be consumed by the first assertion and throw `bodyUsed`
    // on the second, masking the ApiRequestError we mean to assert.
    const fetchImpl = vi.fn().mockImplementation(() =>
      Promise.resolve(jsonResponse(422, { statusCode: 422, message: 'PROGRESS has a fixed weekly cadence' })),
    );
    const client = createApiClient(ctx, fetchImpl);
    await expect(client.putJson('/plants/p1/frequency', {})).rejects.toMatchObject({
      status: 422,
      body: { statusCode: 422, message: 'PROGRESS has a fixed weekly cadence' },
    });
    await expect(client.putJson('/plants/p1/frequency', {})).rejects.toBeInstanceOf(ApiRequestError);
  });

  it('never hardcodes a URL — it uses ctx.apiBaseUrl', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    const client = createApiClient({ ...ctx, apiBaseUrl: 'http://other:5501' }, fetchImpl);
    await client.getJson('/plants/p1/care');
    expect(fetchImpl.mock.calls[0][0]).toBe('http://other:5501/plants/p1/care');
  });
});
