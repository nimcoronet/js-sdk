import { describe, expect, it, vi } from 'vitest';
import Coronet, { ClientResponseError } from '../../src/index';
import { jsonResponse, mockFetch, textResponse } from './helpers';

describe('retry policy', () => {
  it('is disabled by default (no retries)', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({ message: 'down' }, 503));
    const pb = new Coronet('https://example.com', { fetch });
    await expect(pb.health.check()).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(1);
  });

  it('retries GET requests on configured statuses up to attempts', async () => {
    let count = 0;
    const { fetch, calls } = mockFetch(() => {
      count++;
      return count < 3
        ? jsonResponse({ message: 'busy' }, 503)
        : jsonResponse({ code: 200, message: 'ok', data: {} });
    });
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 2, baseDelay: 0, random: () => 0 },
    });
    const result = await pb.health.check();
    expect((result as any).code).toBe(200);
    expect(calls).toHaveLength(3);
  });

  it('fails after exhausting attempts', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({ message: 'busy' }, 503));
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 2, baseDelay: 0, random: () => 0 },
    });
    await expect(pb.health.check()).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(3);
  });

  it('never retries methods outside the configured method list', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({ message: 'busy' }, 503));
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 3, baseDelay: 0, random: () => 0 },
    });
    await expect(
      pb.send('/api/collections/posts/records', { method: 'POST', body: {} }),
    ).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(1);
  });

  it('retries custom methods when listed (case-insensitive)', async () => {
    let count = 0;
    const { fetch, calls } = mockFetch(() => {
      count++;
      return count === 1
        ? textResponse('bad gateway', 502)
        : jsonResponse({ ok: true });
    });
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, methods: ['post'], baseDelay: 0 },
    });
    const result = await pb.send('/x', { method: 'POST', body: { a: 1 } });
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('retries HEAD requests by default', async () => {
    let count = 0;
    const { fetch, calls } = mockFetch(() => {
      count++;
      return count === 1
        ? new Response(null, { status: 504 })
        : new Response(null, { status: 200 });
    });
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, baseDelay: 0 },
    });
    const res = await pb.fetchRaw('https://example.com/api/health', { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it('retries retryable statuses only when configured', async () => {
    let count = 0;
    const { fetch, calls } = mockFetch(() => {
      count++;
      return count === 1
        ? jsonResponse({ message: 'teapot' }, 418)
        : jsonResponse({ ok: true });
    });
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, statuses: [418], baseDelay: 0 },
    });
    const result = await pb.send('/x', { method: 'GET' });
    expect(result).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('retries network errors', async () => {
    let count = 0;
    const { fetch, calls } = mockFetch(() => {
      count++;
      if (count === 1) throw new TypeError('network down');
      return jsonResponse({ ok: true });
    });
    const pb = new Coronet('https://example.com', {
      fetch,
      retry: { attempts: 1, baseDelay: 0 },
    });
    expect(await pb.send('/x', { method: 'GET' })).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
  });

  it('does not retry aborted requests', async () => {
    const controller = new AbortController();
    const abortFetch = vi.fn((_url: any, init: any) => {
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
        controller.abort();
      });
    });
    const pb = new Coronet('https://example.com', {
      fetch: abortFetch as any,
      retry: { attempts: 3, baseDelay: 0 },
    });
    await expect(
      pb.send('/x', { method: 'GET', signal: controller.signal, requestKey: null }),
    ).rejects.toMatchObject({ isAbort: true });
    expect(abortFetch).toHaveBeenCalledTimes(1);
  });

  it('honours Retry-After in seconds', async () => {
    vi.useFakeTimers();
    try {
      let count = 0;
      const { fetch, calls } = mockFetch(() => {
        count++;
        if (count === 1) {
          return jsonResponse({ message: 'slow down' }, 429, { 'Retry-After': '2' });
        }
        return jsonResponse({ ok: true });
      });
      const pb = new Coronet('https://example.com', {
        fetch,
        retry: { attempts: 1, baseDelay: 10, random: () => 0 },
      });

      const promise = pb.send('/x', { method: 'GET' });
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1999);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toEqual({ ok: true });
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('honours Retry-After as an HTTP date', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
      let count = 0;
      const { fetch, calls } = mockFetch(() => {
        count++;
        if (count === 1) {
          return jsonResponse({ message: 'slow down' }, 503, {
            'Retry-After': 'Thu, 01 Jan 2026 00:00:03 GMT',
          });
        }
        return jsonResponse({ ok: true });
      });
      const pb = new Coronet('https://example.com', {
        fetch,
        retry: { attempts: 1, baseDelay: 10, random: () => 0 },
      });

      const promise = pb.send('/x', { method: 'GET' });
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(2999);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toEqual({ ok: true });
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses exponential backoff with full jitter bounded by maxDelay', async () => {
    vi.useFakeTimers();
    try {
      const randoms = [0.5, 0.25, 1];
      let randomIndex = 0;
      const { fetch, calls } = mockFetch(jsonResponse({ message: 'busy' }, 503));
      const pb = new Coronet('https://example.com', {
        fetch,
        retry: {
          attempts: 3,
          baseDelay: 100,
          maxDelay: 250,
          random: () => randoms[randomIndex++] ?? 0,
        },
      });

      const promise = pb.send('/x', { method: 'GET' });
      const assertion = expect(promise).rejects.toMatchObject({ status: 503 });

      // attempt 0 delay: 100 * 0.5 = 50ms
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(49);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(2);

      // attempt 1 delay: min(250, 100*2) * 0.25 = 50ms
      await vi.advanceTimersByTimeAsync(49);
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(3);

      // attempt 2 delay: min(250, 100*4) * 1 = 250ms
      await vi.advanceTimersByTimeAsync(249);
      expect(calls).toHaveLength(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toHaveLength(4);

      await assertion;
      expect(randomIndex).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects during backoff when the request signal aborts', async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const { fetch, calls } = mockFetch(jsonResponse({ message: 'busy' }, 503));
      const pb = new Coronet('https://example.com', {
        fetch,
        retry: { attempts: 3, baseDelay: 1000, random: () => 1 },
      });
      const promise = pb.send('/x', {
        method: 'GET',
        signal: controller.signal,
        requestKey: null,
      });
      const assertion = expect(promise).rejects.toMatchObject({ isAbort: true });

      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      controller.abort();
      await assertion;
      expect(calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('surfaces the final network error as ClientResponseError', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('network down');
    });
    const pb = new Coronet('https://example.com', {
      fetch: failing as any,
      retry: { attempts: 1, baseDelay: 0 },
    });
    const err = await pb.send('/x', { method: 'GET' }).catch((e) => e);
    expect(err).toBeInstanceOf(ClientResponseError);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
