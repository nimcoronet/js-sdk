import type { BaseAuthStore, RecordListOptions, RecordModel, RecordSubscription } from 'pocketbase';

/**
 * Retry policy for failed HTTP requests.
 *
 * Backoff uses exponential delay with full jitter:
 * `random() * min(maxDelay, baseDelay * 2^attempt)`.
 */
export interface RetryOptions {
  /** Number of retries after the initial request (default `0` = disabled). */
  attempts?: number;
  /** HTTP methods that may be retried (default `['GET', 'HEAD']`). */
  methods?: string[];
  /** HTTP response statuses that trigger a retry (default `[429, 502, 503, 504]`). */
  statuses?: number[];
  /** Base delay in milliseconds (default `250`). */
  baseDelay?: number;
  /** Maximum exponential delay in milliseconds (default `5000`). */
  maxDelay?: number;
  /** Random source used for jitter, expected to return a value in `[0, 1]` (default `Math.random`). */
  random?: () => number;
}

/** Options accepted by the {@link Coronet} constructor. */
export interface CoronetOptions {
  /** Auth store instance (same as the PocketBase positional second argument). */
  authStore?: BaseAuthStore | null;
  /** Language code sent as `Accept-Language` (default `en-US`). */
  lang?: string;
  /** Per-request timeout in milliseconds. Aborts with a `ClientResponseError` with `isAbort = true`. */
  timeout?: number;
  /** Retry policy. Disabled unless `attempts` is greater than zero. */
  retry?: RetryOptions;
  /** Custom fetch implementation used for every request. */
  fetch?: typeof fetch;
}

/** Options for {@link Coronet.forTenant}. */
export interface ForTenantOptions extends CoronetOptions {
  /** Tenant routing mode (default `'path'`). */
  mode?: 'subdomain' | 'path';
}

/** Tenant routing modes supported by Coronet. */
export type TenantMode = 'subdomain' | 'path';

/** One tenant entry returned by the Coronet control plane. */
export interface TenantInfo {
  slug: string;
  open: boolean;
  lastUsed: number;
  url: string;
  suspended: boolean;
}

/** Response of `GET /health` on the control plane. */
export interface TenantHealth {
  status: string;
  open: number;
  total: number;
}

/** Response of `GET /tenants` on the control plane. */
export interface TenantList {
  items: TenantInfo[];
}

/** Request body for `POST /tenants` on the control plane. */
export interface TenantCreateInput {
  slug: string;
  superuserEmail?: string;
  superuserPassword?: string;
}

/** Response of `POST /tenants` on the control plane. */
export interface TenantCreateResponse {
  slug: string;
  url: string;
  installerUrl?: string;
}

/** Response of `POST /migrate` on the control plane. */
export interface TenantMigrateResult {
  ok: string[];
  failed: Array<{ slug: string; error: string }>;
}

/** Options for {@link TenantsControl}. */
export interface TenantsControlOptions {
  /** Custom fetch implementation. */
  fetch?: typeof fetch;
}

/** Column metadata returned by `POST /api/sql`. */
export interface SqlColumn {
  name: string;
  type: string;
  nullable: boolean;
}

/** Response of `POST /api/sql`. */
export interface SqlResult {
  execTime: number;
  affectedRows: number;
  columns: SqlColumn[];
  rows: Array<Array<string | null>>;
}

/** Options for {@link CoronetRecordService.live}. */
export interface LiveQueryOptions extends RecordListOptions {
  /** Page size used for each refetch (default `200`). */
  perPage?: number;
  /** Debounce interval in milliseconds for realtime events (default `50`). */
  debounce?: number;
}

/** Change information passed to a live query callback. */
export type LiveQueryChange<T = RecordModel> = RecordSubscription<T>;

/** Handle returned by {@link CoronetRecordService.live}. */
export interface LiveQuery<T = RecordModel> {
  /** The latest list of items fetched from the server. */
  readonly items: T[];
  /** Refetches the list immediately, updates `items`, invokes the callback and returns the new items. */
  refresh(): Promise<T[]>;
  /** Stops listening for realtime events and closes the query. */
  unsubscribe(): Promise<void>;
}

/** Callback invoked with the latest live query items and the change that triggered a refetch. */
export type LiveQueryCallback<T = RecordModel> = (items: T[], change?: LiveQueryChange<T>) => void;

/** Options for {@link CoronetFileService.download}. */
export interface FileDownloadOptions {
  /** Short-lived file token appended as the `token` query parameter. */
  token?: string;
  /** Thumbnail size passed as the `thumb` query parameter. */
  thumb?: string;
  /** Byte range `[start, end?]` sent as a `Range: bytes=start-end` header. */
  range?: [number, number?];
}

/** Body accepted by {@link CoronetRecordService.upgradeAnonymous}; extra fields are forwarded. */
export interface UpgradeAnonymousData {
  email: string;
  password: string;
  passwordConfirm: string;
  [key: string]: any;
}
