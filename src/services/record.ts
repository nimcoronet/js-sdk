import { RecordService } from 'pocketbase';
import type {
  CommonOptions,
  RecordAuthResponse,
  RecordFullListOptions,
  RecordModel,
  RecordSubscription,
  UnsubscribeFunc,
} from 'pocketbase';
import { createLiveQuery } from '../live';
import type { LiveQueryService } from '../live';
import type {
  LiveQuery,
  LiveQueryCallback,
  LiveQueryOptions,
  UpgradeAnonymousData,
} from '../types';

/**
 * Coronet record service extending PocketBase's `RecordService` with anonymous
 * authentication, live queries and a lazy pagination iterator.
 */
export class CoronetRecordService<M = RecordModel> extends RecordService<M> {
  /**
   * Signs in anonymously (`POST /api/collections/{collection}/auth-anonymous`).
   *
   * The returned auth token and record are saved to the client's auth store,
   * just like `authWithPassword`.
   */
  async authAnonymously<T = M>(options?: CommonOptions): Promise<RecordAuthResponse<T>> {
    const data = await this.client.send<any>(
      `${this.baseCollectionPath}/auth-anonymous`,
      { ...options, method: 'POST' },
    );
    return this.authResponse<T>(data);
  }

  /**
   * Upgrades the current anonymous session to an email/password account
   * (`POST /api/collections/{collection}/upgrade-anonymous`).
   *
   * All extra fields are forwarded in the request body. On success the
   * returned auth token and record replace the current auth store entry.
   */
  async upgradeAnonymous<T = M>(
    data: UpgradeAnonymousData,
    options?: CommonOptions,
  ): Promise<RecordAuthResponse<T>> {
    const { email, password, passwordConfirm, ...extra } = data;
    const body = { email, password, passwordConfirm, ...extra };
    const response = await this.client.send<any>(
      `${this.baseCollectionPath}/upgrade-anonymous`,
      { ...options, method: 'POST', body },
    );
    return this.authResponse<T>(response);
  }

  /**
   * Lazily iterates through records in pages without requesting the total count.
   *
   * Pages are fetched with `skipTotal: true` and iteration stops as soon as a
   * page shorter than `batch` is returned.
   */
  async *iterate<T = M>(
    options: RecordFullListOptions = {},
  ): AsyncGenerator<T, void, unknown> {
    const { batch, ...listOptions } = options;
    const pageSize = batch && batch > 0 ? batch : 200;
    let page = 1;

    while (true) {
      const result = await this.getList<T>(page, pageSize, {
        ...listOptions,
        skipTotal: true,
      });
      const items = result.items ?? [];
      for (const item of items) {
        yield item;
      }
      if (items.length < pageSize) {
        return;
      }
      page++;
    }
  }

  /**
   * Creates a live query for the collection.
   *
   * Fetches the initial page with `getList(1, perPage, ...)`, then subscribes
   * to `*` realtime changes and refetches (debounced) so that filters, sorts,
   * expands and API rules stay server-evaluated. Also refetches after a
   * `PB_CONNECT` realtime reconnect event.
   */
  async live<T = M>(
    options: LiveQueryOptions = {},
    callback: LiveQueryCallback<T>,
  ): Promise<LiveQuery<T>> {
    return createLiveQuery<T>(
      this as unknown as LiveQueryService<T>,
      options,
      callback,
    );
  }

  /**
   * Subscribe to realtime changes for a topic.
   */
  override subscribe<T = M>(
    topic: string,
    callback: (data: RecordSubscription<T>) => void,
    options?: any,
  ): Promise<UnsubscribeFunc> {
    return super.subscribe<T>(topic, callback, options);
  }
}
