import { afterEach, describe, expect, it, vi } from 'vitest';
import Coronet from '../../src/index';
import type { LiveQueryChange } from '../../src/index';
import { jsonResponse } from './helpers';

function list(items: any[]) {
  return jsonResponse({
    page: 1,
    perPage: 200,
    totalItems: items.length,
    totalPages: 1,
    items,
  });
}

function setupLive(responses: Array<() => Response | Promise<Response>>) {
  let index = 0;
  const fetch = vi.fn(async (_url: any, init: any) => {
    const next = responses[index++];
    if (!next) throw new Error(`Unexpected fetch call #${index}`);
    return next();
  });
  const pb = new Coronet('https://example.com', { fetch: fetch as any });

  const handlers = new Map<string, (data: any) => void>();
  const unsubscribed: string[] = [];
  const subscribe = vi.spyOn(pb.realtime, 'subscribe').mockImplementation(
    async (topic: string, callback: (data: any) => void) => {
      handlers.set(topic, callback);
      return async () => {
        unsubscribed.push(topic);
      };
    },
  );

  return { pb, fetch, handlers, unsubscribed, subscribe };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('live queries', () => {
  it('performs initial getList, subscribes to * and PB_CONNECT, then invokes callback', async () => {
    vi.useFakeTimers();
    const first = [{ id: '1', title: 'one' }];
    const { pb, fetch, handlers, subscribe } = setupLive([() => list(first)]);
    const events: Array<{ items: any[]; change?: any }> = [];

    const live = await pb.collection('posts').live(
      {
        filter: 'published = true',
        sort: '-created',
        expand: 'author',
        fields: 'id,title',
        perPage: 10,
        debounce: 50,
      },
      (items, change) => {
        events.push({ items, change });
      },
    );

    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.pathname).toBe('/api/collections/posts/records');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('perPage')).toBe('10');
    expect(url.searchParams.get('filter')).toBe('published = true');
    expect(url.searchParams.get('sort')).toBe('-created');
    expect(url.searchParams.get('expand')).toBe('author');
    expect(url.searchParams.get('fields')).toBe('id,title');

    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subscribe.mock.calls.map((c) => c[0])).toEqual([
      'posts/*',
      'PB_CONNECT',
    ]);
    expect(handlers.has('posts/*')).toBe(true);
    expect(handlers.has('PB_CONNECT')).toBe(true);
    expect(live.items).toEqual(first);
    expect(events).toEqual([{ items: first, change: undefined }]);
  });

  it('refetches with debounce on realtime events and sends the last change', async () => {
    vi.useFakeTimers();
    const initial = [{ id: '1', title: 'one' }];
    const updated = [
      { id: '1', title: 'one' },
      { id: '2', title: 'two' },
    ];
    const { pb, fetch, handlers } = setupLive([
      () => list(initial),
      () => list(updated),
    ]);
    const events: Array<{ items: any[]; change?: LiveQueryChange }> = [];

    const live = await pb.collection('posts').live({ debounce: 50 }, (items, change) => {
      events.push({ items, change });
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    const wildcard = handlers.get('posts/*')!;
    wildcard({ action: 'update', record: { id: '1', title: 'one!' } });
    await vi.advanceTimersByTimeAsync(30);
    wildcard({ action: 'create', record: { id: '2', title: 'two' } });
    expect(fetch).toHaveBeenCalledTimes(1);

    // First event timer was reset by the second event.
    await vi.advanceTimersByTimeAsync(30);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20);
    expect(fetch).toHaveBeenCalledTimes(2);

    const url = new URL(fetch.mock.calls[1][0]);
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('perPage')).toBe('200');
    expect(url.searchParams.get('filter')).toBeNull();

    expect(live.items).toEqual(updated);
    expect(events.at(-1)).toEqual({
      items: updated,
      change: { action: 'create', record: { id: '2', title: 'two' } },
    });
  });

  it('supports manual refresh()', async () => {
    vi.useFakeTimers();
    const first = [{ id: '1' }];
    const second = [{ id: '1' }, { id: '2' }];
    const { pb, fetch } = setupLive([() => list(first), () => list(second)]);
    const events: any[] = [];
    const live = await pb.collection('posts').live({}, (items, change) => {
      events.push({ items, change });
    });

    const refreshed = await live.refresh();
    expect(refreshed).toEqual(second);
    expect(live.items).toEqual(second);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(events).toHaveLength(2);
    expect(events[1].change).toBeUndefined();
  });

  it('refetches after PB_CONNECT reconnect events', async () => {
    vi.useFakeTimers();
    const initial = [{ id: '1' }];
    const afterReconnect = [{ id: '1' }, { id: '3' }];
    const { pb, fetch, handlers } = setupLive([
      () => list(initial),
      () => list(afterReconnect),
    ]);
    const changes: any[] = [];
    const live = await pb.collection('posts').live({ debounce: 20 }, (items, change) => {
      changes.push({ items, change });
    });

    const onConnect = handlers.get('PB_CONNECT')!;
    onConnect({ action: 'connect' });
    await vi.advanceTimersByTimeAsync(19);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(live.items).toEqual(afterReconnect);
    expect(changes.at(-1).change).toBeUndefined();
  });

  it('unsubscribe() clears pending timers, unsubscribes both topics and is idempotent', async () => {
    vi.useFakeTimers();
    const { pb, fetch, handlers, unsubscribed } = setupLive([
      () => list([{ id: '1' }]),
      () => list([{ id: '2' }]),
    ]);
    const live = await pb.collection('posts').live({ debounce: 100 }, () => {});

    handlers.get('posts/*')!({ action: 'create', record: { id: '2' } });
    await live.unsubscribe();
    expect(unsubscribed).toEqual(['posts/*', 'PB_CONNECT']);

    await vi.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(1);

    // Even invoking a stashed callback after unsubscribe does nothing.
    handlers.get('PB_CONNECT')!({});
    await vi.advanceTimersByTimeAsync(500);
    expect(fetch).toHaveBeenCalledTimes(1);

    await live.unsubscribe();
    expect(unsubscribed).toEqual(['posts/*', 'PB_CONNECT']);
  });

  it('swallows background refresh errors without breaking the live query', async () => {
    vi.useFakeTimers();
    const initial = [{ id: '1' }];
    const second = [{ id: '1' }, { id: '2' }];
    const { pb, fetch, handlers } = setupLive([
      () => list(initial),
      () => jsonResponse({ message: 'boom' }, 500),
      () => list(second),
    ]);
    const live = await pb.collection('posts').live({ debounce: 10 }, () => {});
    handlers.get('posts/*')!({ action: 'update', record: { id: '1' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(live.items).toEqual(initial);

    handlers.get('posts/*')!({ action: 'create', record: { id: '2' } });
    await vi.advanceTimersByTimeAsync(10);
    expect(live.items).toEqual(second);
  });

  it('generic type flows through live callback and items', async () => {
    vi.useFakeTimers();
    const { pb } = setupLive([() => list([{ id: '1', title: 'one' }])]);
    const live = await pb
      .collection<{ id: string; title: string }>('posts')
      .live({}, (items) => {
        const titles: string[] = items.map((item) => item.title);
        expect(titles).toEqual(['one']);
      });
    expect(live.items[0].title).toBe('one');
  });
});
