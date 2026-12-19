import { describe, expect, it, vi } from 'vitest';
import Coronet, {
  ClientResponseError,
  TenantsControl,
  buildTenantUrl,
  isValidTenantSlug,
} from '../../src/index';
import { jsonResponse, mockFetch, textResponse } from './helpers';

describe('tenant URL building and slug validation', () => {
  it('validates slugs like the server', () => {
    expect(isValidTenantSlug('acme')).toBe(true);
    expect(isValidTenantSlug('a')).toBe(true);
    expect(isValidTenantSlug('acme-corp-2')).toBe(true);
    expect(isValidTenantSlug('a'.repeat(63))).toBe(true);

    expect(isValidTenantSlug('')).toBe(false);
    expect(isValidTenantSlug('a'.repeat(64))).toBe(false);
    expect(isValidTenantSlug('Acme')).toBe(false);
    expect(isValidTenantSlug('-acme')).toBe(false);
    expect(isValidTenantSlug('acme-')).toBe(false);
    expect(isValidTenantSlug('ac_me')).toBe(false);
    expect(isValidTenantSlug('ac.me')).toBe(false);
    for (const reserved of ['www', 'api', 'admin', 'control', 't', '_']) {
      expect(isValidTenantSlug(reserved)).toBe(false);
    }
  });

  it('builds path-mode tenant URLs', () => {
    expect(buildTenantUrl('https://example.com', 'acme')).toBe(
      'https://example.com/t/acme',
    );
    expect(buildTenantUrl('https://example.com/', 'acme', 'path')).toBe(
      'https://example.com/t/acme',
    );
    expect(buildTenantUrl('http://localhost:8090', 'acme')).toBe(
      'http://localhost:8090/t/acme',
    );
  });

  it('builds subdomain-mode tenant URLs', () => {
    expect(buildTenantUrl('https://example.com', 'acme', 'subdomain')).toBe(
      'https://acme.example.com',
    );
    expect(buildTenantUrl('http://localhost:8090/', 'acme', 'subdomain')).toBe(
      'http://acme.localhost:8090',
    );
  });

  it('rejects invalid slugs and modes', () => {
    expect(() => buildTenantUrl('https://example.com', 'Bad')).toThrow();
    expect(() => buildTenantUrl('https://example.com', 'api')).toThrow();
    expect(() =>
      buildTenantUrl('https://example.com', 'acme', 'nope' as any),
    ).toThrow();
  });

  it('Coronet.forTenant returns a configured Coronet instance', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({ code: 200, message: 'ok', data: {} }));
    const pathClient = Coronet.forTenant('https://example.com', 'acme', { fetch });
    expect(pathClient).toBeInstanceOf(Coronet);
    expect(pathClient.baseURL).toBe('https://example.com/t/acme');
    await pathClient.health.check();
    expect(calls[0].url).toBe('https://example.com/t/acme/api/health');

    const sub = Coronet.forTenant('https://example.com', 'acme', {
      mode: 'subdomain',
    });
    expect(sub.baseURL).toBe('https://acme.example.com');

    expect(() => Coronet.forTenant('https://example.com', 't')).toThrow();
  });
});

describe('TenantsControl', () => {
  function makeControl(handler: (url: string, init: RequestInit, calls: any[]) => Response) {
    const { fetch, calls } = mockFetch((url, init, all) => handler(url, init, all));
    const control = new TenantsControl('http://127.0.0.1:8099/', 'secret-token', {
      fetch,
    });
    return { control, calls };
  }

  it('health() does not send Authorization', async () => {
    const { control, calls } = makeControl(() =>
      jsonResponse({ status: 'ok', open: 1, total: 2 }),
    );
    const health = await control.health();
    expect(health).toEqual({ status: 'ok', open: 1, total: 2 });
    expect(calls[0].url).toBe('http://127.0.0.1:8099/health');
    expect(calls[0].method).toBe('GET');
    expect((calls[0].init.headers as any).Authorization).toBeUndefined();
  });

  it('list() sends Bearer auth and returns the items envelope', async () => {
    const item = {
      slug: 'acme',
      open: true,
      lastUsed: 123,
      url: 'https://acme.example.com',
      suspended: false,
    };
    const { control, calls } = makeControl(() => jsonResponse({ items: [item] }));
    expect(await control.list()).toEqual({ items: [item] });
    expect(calls[0].url).toBe('http://127.0.0.1:8099/tenants');
    expect((calls[0].init.headers as any).Authorization).toBe('Bearer secret-token');
  });

  it('get() encodes and requests a single tenant', async () => {
    const { control, calls } = makeControl(() =>
      jsonResponse({ slug: 'acme', open: true, lastUsed: 0, url: '', suspended: false }),
    );
    await control.get('acme');
    expect(calls[0].url).toBe('http://127.0.0.1:8099/tenants/acme');
    expect(calls[0].method).toBe('GET');
  });

  it('create() posts JSON and returns the created tenant', async () => {
    const { control, calls } = makeControl(() =>
      jsonResponse({ slug: 'acme', url: 'https://acme.example.com' }, 201),
    );
    const result = await control.create({
      slug: 'acme',
      superuserEmail: 'admin@acme.test',
      superuserPassword: '1234567890',
    });
    expect(result).toEqual({ slug: 'acme', url: 'https://acme.example.com' });
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe('http://127.0.0.1:8099/tenants');
    expect(calls[0].body).toEqual({
      slug: 'acme',
      superuserEmail: 'admin@acme.test',
      superuserPassword: '1234567890',
    });
    expect((calls[0].init.headers as any)['Content-Type']).toBe('application/json');
    expect((calls[0].init.headers as any).Authorization).toBe('Bearer secret-token');
  });

  it('delete(), suspend() and resume() follow the control API', async () => {
    const { control, calls } = makeControl(() => new Response(null, { status: 204 }));
    await expect(control.delete('acme')).resolves.toBeUndefined();
    await expect(control.suspend('acme')).resolves.toBeUndefined();
    await expect(control.resume('acme')).resolves.toBeUndefined();

    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['DELETE', 'http://127.0.0.1:8099/tenants/acme'],
      ['POST', 'http://127.0.0.1:8099/tenants/acme/suspend'],
      ['POST', 'http://127.0.0.1:8099/tenants/acme/resume'],
    ]);
    for (const call of calls) {
      expect((call.init.headers as any).Authorization).toBe('Bearer secret-token');
    }
  });

  it('migrate() posts and returns ok/failed', async () => {
    const payload = { ok: ['acme'], failed: [{ slug: 'broken', error: 'boom' }] };
    const { control, calls } = makeControl(() => jsonResponse(payload));
    expect(await control.migrate()).toEqual(payload);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe('http://127.0.0.1:8099/migrate');
  });

  it('throws ClientResponseError with parsed body on non-2xx responses', async () => {
    const { control } = makeControl(() =>
      jsonResponse(
        { status: 404, message: 'Tenant not found', data: {} },
        404,
      ),
    );
    const err = await control.get('missing').catch((e) => e);
    expect(err).toBeInstanceOf(ClientResponseError);
    expect(err.status).toBe(404);
    expect(err.message).toBe('Tenant not found');
    expect(err.response).toEqual({
      status: 404,
      message: 'Tenant not found',
      data: {},
    });
  });

  it('uses raw text as error message fallback and wraps network errors', async () => {
    const textControl = new TenantsControl('http://127.0.0.1:8099', 't', {
      fetch: async () => textResponse('bad request', 400) as any,
    });
    await expect(textControl.list()).rejects.toMatchObject({
      status: 400,
      message: 'bad request',
    });

    const failing = new TenantsControl('http://127.0.0.1:8099', 't', {
      fetch: vi.fn(async () => {
        throw new TypeError('net fail');
      }) as any,
    });
    const err = await failing.health().catch((e) => e);
    expect(err).toBeInstanceOf(ClientResponseError);
    expect(err.originalError).toBeInstanceOf(TypeError);
  });
});
