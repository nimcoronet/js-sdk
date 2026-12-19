import type { ListResult, RecordModel, UnsubscribeFunc } from 'pocketbase';
import type {
  LiveQuery,
  LiveQueryCallback,
  LiveQueryChange,
  LiveQueryOptions,
} from './types';

/** Minimal record service surface required by a live query. */
export interface LiveQueryService<T = RecordModel> {
  getList(page?: number, perPage?: number, options?: any): Promise<ListResult<T>>;
  subscribe(
    topic: string,
    callback: (data: any) => void,
    options?: any,
  ): Promise<UnsubscribeFunc>;
  readonly client: {
    realtime: {
      subscribe(
        topic: string,
        callback: (data: any) => void,
        options?: any,
      ): Promise<UnsubscribeFunc>;
    };
  };
}

/**
 * Creates a live query over a record service.
 *
 * The initial page is fetched with `getList(1, perPage, ...)`, then the query
 * subscribes to `*` realtime changes (and `PB_CONNECT` reconnects) and
 * refetches with a debounce so filters, sort, expand and API rules remain
 * server-evaluated.
 */
export async function createLiveQuery<T, M = RecordModel>(
  service: LiveQueryService<T>,
  options: LiveQueryOptions,
  callback: LiveQueryCallback<T>,
): Promise<LiveQuery<T>> {
  const { perPage = 200, debounce = 50, ...listOptions } = options;

  let items: T[] = [];
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingChange: LiveQueryChange<T> | undefined;
  let unsubscribeWildcard: UnsubscribeFunc | undefined;
  let unsubscribeConnect: UnsubscribeFunc | undefined;
  let loadSeq = 0;

  const load = async (change?: LiveQueryChange<T>): Promise<T[]> => {
    const seq = ++loadSeq;
    // requestKey: null disables the base SDK's auto-cancellation, so a live
    // refetch never aborts (or is aborted by) the app's own getList calls.
    const result = await service.getList(1, perPage, { requestKey: null, ...listOptions });
    const nextItems = result.items ?? [];
    if (seq !== loadSeq) {
      return nextItems;
    }
    items = nextItems;
    if (!closed) {
      callback(items, change);
    }
    return items;
  };

  items = await load();

  const scheduleRefetch = (change?: LiveQueryChange<T>) => {
    if (closed) return;
    pendingChange = change;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      const pending = pendingChange;
      pendingChange = undefined;
      if (closed) return;
      void load(pending).catch(() => {
        // A failed background refresh should not tear down the live query.
      });
    }, Math.max(0, debounce));
  };

  unsubscribeWildcard = await service.subscribe('*', (event) => {
    scheduleRefetch(event);
  });

  // The base SDK emits PB_CONNECT on every (re)connect; refetch in case
  // events were missed while the SSE connection was down.
  unsubscribeConnect = await service.client.realtime.subscribe(
    'PB_CONNECT',
    () => {
      scheduleRefetch(undefined);
    },
  );

  const liveQuery: LiveQuery<T> = {
    get items() {
      return items;
    },
    refresh: () => load(undefined),
    unsubscribe: async () => {
      if (closed) return;
      closed = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      pendingChange = undefined;
      const unsubs = [unsubscribeWildcard, unsubscribeConnect].filter(
        (fn): fn is UnsubscribeFunc => typeof fn === 'function',
      );
      unsubscribeWildcard = undefined;
      unsubscribeConnect = undefined;
      await Promise.allSettled(unsubs.map((fn) => fn()));
    },
  };

  return liveQuery;
}
