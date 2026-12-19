import PocketBase, { BaseAuthStore } from 'pocketbase';
import type {
  BeforeSendResult,
  CommonOptions,
  RecordModel,
  SendOptions,
} from 'pocketbase';
import { createResilientFetch } from './retry';
import { upgradeFileService, CoronetFileService } from './services/files';
import { CoronetRecordService } from './services/record';
import { SqlService } from './services/sql';
import { buildTenantUrl } from './tenants';
import type { CoronetOptions, ForTenantOptions, RetryOptions } from './types';

function isAuthStoreLike(value: unknown): value is BaseAuthStore {
  if (value instanceof BaseAuthStore) return true;
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as any).save === 'function' &&
    typeof (value as any).clear === 'function' &&
    typeof (value as any).onChange === 'function'
  );
}

type BeforeSendHook = NonNullable<PocketBase['beforeSend']>;

/**
 * Coronet JS SDK client.
 *
 * Extends the official PocketBase `Client`, keeping every inherited method
 * unchanged while adding anonymous auth, multi-tenancy helpers, live queries,
 * pagination iteration, SQL console, OpenAPI, file downloads and resilient
 * fetch policies (timeout + retry).
 */
export class Coronet extends PocketBase {
  /** Coronet file service (extends the base `FileService` with `download()`). */
  declare readonly files: CoronetFileService;

  /** Coronet SQL console service (`POST /api/sql`). */
  readonly sql: SqlService;

  private readonly customFetch?: typeof fetch;
  private readonly timeout?: number;
  private readonly retry?: RetryOptions;
  private readonly wrappedFetches = new WeakMap<Function, typeof fetch>();
  private readonly fetchMarker = Symbol('coronet-wrapped-fetch');
  private readonly coronetRecordServices = new Map<string, CoronetRecordService<any>>();

  /**
   * Creates a new Coronet client.
   *
   * Supports both the PocketBase positional signature
   * `new Coronet(url, authStore?, lang?)` and the options object signature
   * `new Coronet(url, { authStore?, lang?, timeout?, retry?, fetch? })`.
   */
  constructor(baseURL?: string, options?: CoronetOptions);
  constructor(baseURL?: string, authStore?: BaseAuthStore | null, lang?: string);
  constructor(
    baseURL?: string,
    authStoreOrOptions?: BaseAuthStore | null | CoronetOptions,
    lang?: string,
  ) {
    let resolvedOptions: CoronetOptions;
    let authStore: BaseAuthStore | null;

    if (authStoreOrOptions === null || isAuthStoreLike(authStoreOrOptions)) {
      authStore = authStoreOrOptions;
      resolvedOptions = { lang };
    } else if (authStoreOrOptions && typeof authStoreOrOptions === 'object') {
      resolvedOptions = authStoreOrOptions;
      authStore = authStoreOrOptions.authStore ?? null;
    } else {
      authStore = null;
      resolvedOptions = { lang };
    }

    super(baseURL, authStore, resolvedOptions.lang ?? lang);

    this.customFetch = resolvedOptions.fetch;
    this.timeout = resolvedOptions.timeout;
    this.retry = resolvedOptions.retry;
    this.sql = new SqlService(this);

    // Upgrade the base FileService instance in place to the Coronet subclass.
    upgradeFileService(this);

    patchRealtimeSubscribe(this);

    // Intercept `beforeSend` assignments so user hooks and Coronet's fetch
    // wrapper (timeout + retry) are composed instead of replacing each other.
    let userHook: BeforeSendHook | undefined;
    const self = this;
    Object.defineProperty(this, 'beforeSend', {
      configurable: true,
      enumerable: true,
      get() {
        return self.composeBeforeSend(userHook);
      },
      set(hook: BeforeSendHook | undefined) {
        userHook = hook;
      },
    });
  }

  private composeBeforeSend(userHook: BeforeSendHook | undefined): BeforeSendHook {
    const self = this;
    return async (url: string, options: SendOptions): Promise<BeforeSendResult> => {
      let currentUrl = url;
      let currentOptions: any = options;

      if (userHook) {
        const result = await userHook(currentUrl, currentOptions);
        if (result && typeof result === 'object') {
          const r = result as any;
          if ('url' in r || 'options' in r) {
            if (r.url !== undefined) currentUrl = r.url;
            if (r.options !== undefined) currentOptions = r.options;
          } else if (Object.keys(r).length > 0) {
            currentOptions = r;
          }
        }
      }

      const baseFetch = (currentOptions.fetch ??
        self.customFetch ??
        globalThis.fetch) as typeof fetch;
      const wrapped = self.wrapFetch(baseFetch);
      return {
        url: currentUrl,
        options: { ...currentOptions, fetch: wrapped },
      };
    };
  }

  private wrapFetch(baseFetch: typeof fetch): typeof fetch {
    if ((baseFetch as any)[this.fetchMarker] === this) {
      return baseFetch;
    }
    let wrapped = this.wrappedFetches.get(baseFetch);
    if (!wrapped) {
      wrapped = createResilientFetch(baseFetch, {
        timeout: this.timeout,
        retry: this.retry,
      });
      (wrapped as any)[this.fetchMarker] = this;
      this.wrappedFetches.set(baseFetch, wrapped);
    }
    return wrapped;
  }

  /**
   * Internal raw fetch helper used by file downloads. Applies the configured
   * fetch implementation, timeout and retry policy without JSON parsing.
   *
   * @internal
   */
  async fetchRaw(url: string, init: RequestInit = {}): Promise<Response> {
    const baseFetch = (this.customFetch ?? globalThis.fetch) as typeof fetch;
    return this.wrapFetch(baseFetch)(url, init);
  }

  /**
   * Returns true when the current auth store record is an anonymous record
   * (`anonymous === true`).
   */
  get isAnonymous(): boolean {
    return this.authStore.record?.anonymous === true;
  }

  /**
   * Returns the cached Coronet record service for the given collection.
   */
  override collection<M = RecordModel>(idOrName: string): CoronetRecordService<M> {
    let service = this.coronetRecordServices.get(idOrName);
    if (!service) {
      service = new CoronetRecordService(this, idOrName);
      this.coronetRecordServices.set(idOrName, service);
    }
    return service as CoronetRecordService<M>;
  }

  /**
   * Fetches the server's OpenAPI document (`GET /api/openapi.json`).
   */
  async openapi(options: CommonOptions = {}): Promise<Record<string, any>> {
    return this.send<Record<string, any>>('/api/openapi.json', {
      ...options,
      method: 'GET',
    });
  }

  /**
   * Creates a client pointed at a specific tenant.
   *
   * @param hostUrl Base host URL, e.g. `https://example.com`.
   * @param slug Tenant slug (validated like the server).
   * @param options Client options plus `mode` (`'path'` default or `'subdomain'`).
   */
  static forTenant(
    hostUrl: string,
    slug: string,
    options: ForTenantOptions = {},
  ): Coronet {
    const { mode = 'path', ...clientOptions } = options;
    return new Coronet(buildTenantUrl(hostUrl, slug, mode), clientOptions);
  }
}

/**
 * Works around a race in the base SDK's realtime service (pocketbase 0.26.x):
 * a `subscribe()` made while the initial subscriptions POST is still in flight
 * (`isConnected` false because a connect is pending) only waits for that
 * connect, so its topic is never sent to the server and its listener is never
 * attached; the subscription silently receives no events. After every
 * subscribe we resubmit when the base service reports unsent subscriptions
 * (it then sends all topics and attaches all listeners).
 *
 * @internal
 */
export function patchRealtimeSubscribe(client: PocketBase): void {
  const rt = client.realtime as any;
  if (
    !rt ||
    typeof rt.subscribe !== 'function' ||
    typeof rt.hasUnsentSubscriptions !== 'function' ||
    typeof rt.submitSubscriptions !== 'function'
  ) {
    return; // a future base SDK changed its internals: keep its behaviour
  }
  const original = rt.subscribe.bind(rt);
  rt.subscribe = async (...args: any[]) => {
    const unsubscribe = await original(...args);
    if (rt.isConnected && rt.hasUnsentSubscriptions()) {
      await rt.submitSubscriptions();
    }
    return unsubscribe;
  };
}

export default Coronet;
