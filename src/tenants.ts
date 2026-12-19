import { ClientResponseError } from 'pocketbase';
import type {
  TenantCreateInput,
  TenantCreateResponse,
  TenantHealth,
  TenantInfo,
  TenantList,
  TenantMigrateResult,
  TenantsControlOptions,
} from './types';

const RESERVED_SLUGS = new Set(['www', 'api', 'admin', 'control', 't', '_']);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Returns whether the given slug is a valid Coronet tenant slug.
 *
 * Slugs are 1-63 lower-case letters/digits/hyphens, must start and end with a
 * letter or digit and may not be one of the reserved names (`www`, `api`,
 * `admin`, `control`, `t`, `_`).
 */
export function isValidTenantSlug(slug: string): boolean {
  return typeof slug === 'string' && SLUG_RE.test(slug) && !RESERVED_SLUGS.has(slug);
}

function assertValidTenantSlug(slug: string): void {
  if (!isValidTenantSlug(slug)) {
    throw new Error(`Invalid tenant slug: ${String(slug)}`);
  }
}

/**
 * Builds a tenant base URL from a host URL and tenant slug.
 *
 * - `subdomain` mode: `https://<slug>.<host>`
 * - `path` mode: `<host>/t/<slug>`
 */
export function buildTenantUrl(
  hostUrl: string,
  slug: string,
  mode: 'subdomain' | 'path' = 'path',
): string {
  assertValidTenantSlug(slug);
  if (mode !== 'subdomain' && mode !== 'path') {
    throw new Error(`Invalid tenant mode: ${String(mode)}`);
  }

  const url = new URL(hostUrl);
  url.search = '';
  url.hash = '';

  if (mode === 'subdomain') {
    url.hostname = `${slug}.${url.hostname}`;
    return url.toString().replace(/\/$/, '');
  }

  const basePath = url.pathname.replace(/\/+$/, '');
  url.pathname = `${basePath}/t/${slug}`;
  return url.toString();
}

/**
 * Client for the Coronet multi-tenancy control plane.
 *
 * All endpoints except `health()` send `Authorization: Bearer <token>` and
 * errors are surfaced as `ClientResponseError`.
 */
export class TenantsControl {
  readonly controlUrl: string;
  readonly token: string;
  private readonly customFetch?: typeof fetch;

  constructor(controlUrl: string, token: string, options: TenantsControlOptions = {}) {
    this.controlUrl = controlUrl.replace(/\/+$/, '');
    this.token = token;
    this.customFetch = options.fetch;
  }

  private buildUrl(path: string): string {
    return `${this.controlUrl}${path}`;
  }

  private async request<T>(
    method: string,
    path: string,
    options: { auth?: boolean; body?: unknown } = {},
  ): Promise<T> {
    const url = this.buildUrl(path);
    const headers: Record<string, string> = {};
    if (options.auth !== false) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    let body: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    headers.Accept = 'application/json';

    const fetchImpl = this.customFetch ?? globalThis.fetch;
    let response: Response;
    try {
      response = await fetchImpl(url, { method, headers, body });
    } catch (err: any) {
      throw new ClientResponseError(err);
    }

    const text = await response.text();
    let data: any = undefined;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    if (!response.ok) {
      const errorBody =
        data !== null && typeof data === 'object'
          ? data
          : { message: typeof data === 'string' ? data : response.statusText };
      throw new ClientResponseError({
        url: response.url || url,
        status: response.status,
        response: errorBody,
      });
    }

    return data as T;
  }

  /** Checks control plane liveness. Does not require a token. */
  async health(): Promise<TenantHealth> {
    return this.request<TenantHealth>('GET', '/health', { auth: false });
  }

  /** Lists all tenants. */
  async list(): Promise<TenantList> {
    return this.request<TenantList>('GET', '/tenants');
  }

  /** Returns a single tenant. */
  async get(slug: string): Promise<TenantInfo> {
    return this.request<TenantInfo>('GET', `/tenants/${encodeURIComponent(slug)}`);
  }

  /** Creates a new tenant (optionally with a superuser). */
  async create(input: TenantCreateInput): Promise<TenantCreateResponse> {
    return this.request<TenantCreateResponse>('POST', '/tenants', { body: input });
  }

  /** Deletes a tenant and its data directory. */
  async delete(slug: string): Promise<void> {
    await this.request<void>('DELETE', `/tenants/${encodeURIComponent(slug)}`);
  }

  /** Suspends a tenant (its public URLs answer 503). */
  async suspend(slug: string): Promise<void> {
    await this.request<void>(
      'POST',
      `/tenants/${encodeURIComponent(slug)}/suspend`,
    );
  }

  /** Resumes a suspended tenant. */
  async resume(slug: string): Promise<void> {
    await this.request<void>(
      'POST',
      `/tenants/${encodeURIComponent(slug)}/resume`,
    );
  }

  /** Runs pending migrations for every tenant. */
  async migrate(): Promise<TenantMigrateResult> {
    return this.request<TenantMigrateResult>('POST', '/migrate');
  }
}
