import { describe, expect, it, vi } from 'vitest';
import {
  ClientResponseError as PBClientResponseError,
  LocalAuthStore as PBLocalAuthStore,
} from 'pocketbase';
import Coronet, {
  BaseAuthStore,
  ClientResponseError,
  LocalAuthStore,
  PocketBase,
} from '../../src/index';
import { jsonResponse, mockFetch } from './helpers';

describe('Coronet client constructor and inherited behaviour', () => {
  it('supports the PocketBase positional constructor signature', async () => {
    const store = new LocalAuthStore();
    store.save('tok', { id: 'u1', email: 'a@b.c' } as any);
    const { fetch, calls } = mockFetch(jsonResponse({ code: 200, message: 'ok', data: {} }));
    const pb = new Coronet('https://example.com', store, 'fr');

    expect(pb).toBeInstanceOf(PocketBase);
    expect(pb.baseURL).toBe('https://example.com');
    expect(pb.authStore).toBe(store);
    expect(pb.lang).toBe('fr');

    // Positional auth store still sends its token.
    await pb.health.check({ fetch });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://example.com/api/health');
    expect((calls[0].init.headers as any).Authorization).toBe('tok');
    expect((calls[0].init.headers as any)['Accept-Language']).toBe('fr');
  });

  it('supports positional null auth store', () => {
    const pb = new Coronet('https://example.com', null, 'de');
    expect(pb.authStore).toBeInstanceOf(BaseAuthStore);
    expect(pb.lang).toBe('de');
  });

  it('supports the options constructor with authStore, lang and custom fetch', async () => {
    const store = new LocalAuthStore();
    const { fetch, calls } = mockFetch(jsonResponse({ code: 200, message: 'ok', data: {} }));
    const pb = new Coronet('https://example.com', {
      authStore: store,
      lang: 'es',
      fetch,
    });

    expect(pb.authStore).toBe(store);
    expect(pb.lang).toBe('es');
    await pb.health.check();
    expect(calls[0].url).toBe('https://example.com/api/health');
    expect((calls[0].init.headers as any)['Accept-Language']).toBe('es');
  });

  it('re-exports the official PocketBase named exports', () => {
    expect(ClientResponseError).toBe(PBClientResponseError);
    expect(LocalAuthStore).toBe(PBLocalAuthStore);
  });

  it('honours per-request fetch over the client fetch', async () => {
    const clientFetch = vi.fn(async () => jsonResponse({ code: 200, message: 'client', data: {} }));
    const requestFetch = vi.fn(async () => jsonResponse({ code: 200, message: 'request', data: {} }));
    const pb = new Coronet('https://example.com', { fetch: clientFetch as any });

    const res = await pb.health.check({ fetch: requestFetch as any });
    expect((res as any).message).toBe('request');
    expect(requestFetch).toHaveBeenCalledTimes(1);
    expect(clientFetch).not.toHaveBeenCalled();
  });

  it('composes user beforeSend with timeout/retry wrapping', async () => {
    let calls = 0;
    const { fetch } = mockFetch((url, init) => {
      calls++;
      if (calls === 1) {
        return jsonResponse({ message: 'busy' }, 503);
      }
      return jsonResponse({ code: 200, message: 'ok', data: {}, echo: init.headers['X-Custom'] });
    });

    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, baseDelay: 0 },
    });

    let hookCalls = 0;
    pb.beforeSend = async (url, options) => {
      hookCalls++;
      options.headers = { ...(options.headers as any), 'X-Custom': 'yes' };
      return { url: url + '?from=hook', options: options as any };
    };

    const result = await pb.send('/api/health', { method: 'GET' });
    expect(hookCalls).toBe(1);
    expect(calls).toBe(2);
    expect(result.echo).toBe('yes');
  });

  it('composes beforeSend hooks assigned after construction and replaces cleanly', async () => {
    let calls = 0;
    const { fetch } = mockFetch((url, init) => {
      calls++;
      if (calls === 1) return jsonResponse({ message: 'busy' }, 503);
      return jsonResponse({ ok: true, header: init.headers['X-Replaced'] });
    });

    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, baseDelay: 0 },
    });
    pb.beforeSend = (url, options) => {
      options.headers = { ...(options.headers as any), 'X-Old': '1' };
      return { options };
    };
    pb.beforeSend = (url, options) => {
      options.headers = { ...(options.headers as any), 'X-Replaced': '2' };
      return { options };
    };

    const result = await pb.send('/test', { method: 'GET' });
    expect(calls).toBe(2);
    expect(result.header).toBe('2');
  });

  it('aborts requests that exceed the configured timeout', async () => {
    vi.useFakeTimers();
    try {
      const timeoutFetch = vi.fn((_url: any, init: any) => {
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted.');
            err.name = 'AbortError';
            reject(err);
          });
        });
      });
      const pb = new Coronet('https://example.com', {
        timeout: 25,
        fetch: timeoutFetch as any,
      });

      const promise = pb.health.check();
      const assertion = expect(promise).rejects.toMatchObject({
        isAbort: true,
        status: 0,
      });
      await vi.advanceTimersByTimeAsync(25);
      await assertion;
      expect(timeoutFetch).toHaveBeenCalledTimes(1);

      try {
        await promise;
      } catch (err: any) {
        expect(err).toBeInstanceOf(ClientResponseError);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not time out when the response arrives in time', async () => {
    vi.useFakeTimers();
    try {
      const { fetch } = mockFetch(jsonResponse({ code: 200, message: 'ok', data: {} }));
      const pb = new Coronet('https://example.com', { timeout: 100, fetch });
      const result = await pb.health.check();
      expect((result as any).code).toBe(200);
      await vi.advanceTimersByTimeAsync(500);
    } finally {
      vi.useRealTimers();
    }
  });

  it('inherited collection returns CoronetRecordService cached per name', () => {
    const pb = new Coronet('https://example.com');
    const posts = pb.collection('posts');
    expect(pb.collection('posts')).toBe(posts);
    expect(posts.constructor.name).toBe('CoronetRecordService');
    expect(pb.collection('_superusers')).toBe(pb.collection('_superusers'));
    expect(pb.admins).toBe(pb.collection('_superusers'));
  });

  it('exposes isAnonymous based on the auth record anonymous flag', () => {
    const pb = new Coronet('https://example.com');
    expect(pb.isAnonymous).toBe(false);

    const store = new BaseAuthStore();
    store.save('tok', { id: '1', anonymous: true } as any);
    const anon = new Coronet('https://example.com', { authStore: store });
    expect(anon.isAnonymous).toBe(true);

    store.save('tok', { id: '2', anonymous: false } as any);
    expect(anon.isAnonymous).toBe(false);

    store.save('tok', { id: '3' } as any);
    expect(anon.isAnonymous).toBe(false);
  });
});
