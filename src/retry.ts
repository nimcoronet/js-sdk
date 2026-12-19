import type { RetryOptions } from './types';

/** Internal fully-resolved retry configuration. */
export interface ResolvedRetry {
  attempts: number;
  methods: Set<string>;
  statuses: Set<number>;
  baseDelay: number;
  maxDelay: number;
  random: () => number;
}

/** Options for {@link createResilientFetch}. */
export interface ResilientFetchOptions {
  timeout?: number;
  retry?: RetryOptions;
}

const DEFAULT_METHODS = ['GET', 'HEAD'];
const DEFAULT_STATUSES = [429, 502, 503, 504];

function resolveRetry(retry?: RetryOptions): ResolvedRetry {
  return {
    attempts: Math.max(0, Math.floor(retry?.attempts ?? 0)),
    methods: new Set(
      (retry?.methods ?? DEFAULT_METHODS).map((m) => String(m).toUpperCase()),
    ),
    statuses: new Set(retry?.statuses ?? DEFAULT_STATUSES),
    baseDelay: retry?.baseDelay ?? 250,
    maxDelay: retry?.maxDelay ?? 5000,
    random: retry?.random ?? Math.random,
  };
}

function abortError(): Error {
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return (
    !!err &&
    typeof err === 'object' &&
    ((err as { name?: string }).name === 'AbortError' ||
      (err as { message?: string }).message === 'Aborted')
  );
}

function getMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== 'undefined' && input instanceof Request && input.method) {
    return input.method.toUpperCase();
  }
  return 'GET';
}

function parseRetryAfter(value: string | null): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (trimmed === '') return undefined;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);

  const date = Date.parse(trimmed);
  if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  return undefined;
}

function computeDelay(
  retry: ResolvedRetry,
  attempt: number,
  retryAfterHeader: string | null,
): number {
  const fromHeader = parseRetryAfter(retryAfterHeader);
  if (fromHeader !== undefined) return fromHeader;

  const exponential = Math.min(
    retry.maxDelay,
    retry.baseDelay * Math.pow(2, attempt),
  );
  const r = Math.min(1, Math.max(0, retry.random()));
  return Math.max(0, exponential * r);
}

function sleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      cleanup();
      reject(abortError());
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  baseFetch: typeof fetch,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeout: number | undefined,
): Promise<Response> {
  if (!timeout || timeout <= 0) {
    return baseFetch(input, init);
  }

  const controller = new AbortController();
  const userSignal = init?.signal ?? null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onUserAbort = () => controller.abort();
  if (userSignal) {
    if (userSignal.aborted) controller.abort();
    else userSignal.addEventListener('abort', onUserAbort, { once: true });
  }

  timer = setTimeout(() => {
    controller.abort();
  }, timeout);

  try {
    return await baseFetch(input, { ...init, signal: controller.signal });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    userSignal?.removeEventListener('abort', onUserAbort);
  }
}

/**
 * Wraps a fetch implementation with an optional per-request timeout and retry policy.
 *
 * Requests are retried only when the HTTP method is in the configured method list.
 * Retryable responses are retried after the configured delay; `Retry-After` headers
 * (seconds or HTTP-date) take precedence over the exponential backoff.
 */
export function createResilientFetch(
  baseFetch: typeof fetch,
  options: ResilientFetchOptions = {},
): typeof fetch {
  const retry = resolveRetry(options.retry);
  const timeout = options.timeout;

  const wrapped = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const method = getMethod(input, init);
    const canRetry = retry.attempts > 0 && retry.methods.has(method);
    const userSignal = init?.signal ?? null;

    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetchWithTimeout(baseFetch, input, init, timeout);
      } catch (err) {
        const shouldRetry = canRetry && attempt < retry.attempts && !isAbortError(err) && !userSignal?.aborted;
        if (!shouldRetry) throw err;

        const delay = computeDelay(retry, attempt, null);
        await sleep(delay, userSignal);
        continue;
      }

      const shouldRetryResponse =
        canRetry &&
        attempt < retry.attempts &&
        retry.statuses.has(response.status);

      if (!shouldRetryResponse) return response;

      const retryAfter = response.headers?.get?.('retry-after') ?? null;
      try {
        // Do not await: cancelling a teed/cloned body stream can never settle.
        const cancelled = response.body?.cancel?.();
        if (cancelled && typeof cancelled.catch === 'function') {
          cancelled.catch(() => {});
        }
      } catch {
        // Ignore errors while discarding the retryable response body.
      }

      const delay = computeDelay(retry, attempt, retryAfter);
      await sleep(delay, userSignal);
    }
  };

  return wrapped as typeof fetch;
}
