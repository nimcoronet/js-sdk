# Client

The main entry point is the default export `Coronet` (also available as the named export `Coronet`), which
extends the official PocketBase `Client`. The official `PocketBase` class is also re-exported as a named export.

```ts
import Coronet from '@nimcoronet/sdk';

const pb = new Coronet('https://example.com');
```

## Constructor

Both the options-object signature and the PocketBase positional signature are supported:

```ts
// Options object
const pb = new Coronet('https://example.com', {
  authStore: new LocalAuthStore(),
  lang: 'en-US',
  timeout: 10_000,
  retry: { attempts: 3 },
  fetch: customFetch,
});

// Positional PocketBase signature: (baseURL, authStore?, lang?)
const pb2 = new Coronet('https://example.com', new LocalAuthStore(), 'en-US');
const pb3 = new Coronet('https://example.com', null, 'de');
```

### Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `authStore` | `BaseAuthStore \| null` | `LocalAuthStore` in browsers / `BaseAuthStore` otherwise (base SDK default) | Auth store holding the token and record |
| `lang` | `string` | `"en-US"` | Sent as the `Accept-Language` header |
| `timeout` | `number` | none | Per-request timeout in milliseconds. Aborts the request with a `ClientResponseError` where `isAbort === true` |
| `retry` | `RetryOptions` | disabled (`attempts: 0`) | Retry policy for failed requests |
| `fetch` | `typeof fetch` | `globalThis.fetch` | Custom fetch implementation used for every request |

The base URL may include a path prefix (for example `https://example.com/t/acme` for a path-routed tenant).

### Timeout

```ts
const pb = new Coronet('https://example.com', { timeout: 5000 });

try {
  await pb.collection('posts').getList();
} catch (err) {
  // ClientResponseError with isAbort = true, status = 0
}
```

The timeout applies to every request made through the client, including `pb.files.download()`. It does not retry
aborted requests, and user-supplied `AbortSignal`s are honoured alongside the timeout.

### Retry

```ts
const pb = new Coronet('https://example.com', {
  retry: {
    attempts: 3,
    methods: ['GET', 'HEAD'],
    statuses: [429, 502, 503, 504],
    baseDelay: 250,
    maxDelay: 5000,
  },
});
```

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `attempts` | `number` | `0` (off) | Number of retries after the initial request |
| `methods` | `string[]` | `['GET', 'HEAD']` | HTTP methods eligible for retry (case-insensitive; non-listed methods are never retried) |
| `statuses` | `number[]` | `[429, 502, 503, 504]` | Response status codes that trigger a retry |
| `baseDelay` | `number` | `250` | Base delay in milliseconds |
| `maxDelay` | `number` | `5000` | Maximum exponential delay in milliseconds |
| `random` | `() => number` | `Math.random` | Random source for full jitter, returning a value in `[0, 1]` (useful for deterministic tests) |

Backoff uses exponential delay with full jitter:
`random() * min(maxDelay, baseDelay * 2^attempt)`.

- A `Retry-After` response header takes precedence over the exponential backoff. Both delta seconds
  (`Retry-After: 2`) and HTTP-date values are parsed; past dates yield no delay.
- Network errors (fetch rejections) are retried for eligible methods, except aborts (`AbortError` / aborted
  user signal).
- The retry loop stops when `attempts` is exhausted and returns the final response or error.
- Writes (`POST`, `PATCH`, `PUT`, `DELETE`, ...) are never retried unless you explicitly list them in `methods`.
- A request signal abort during backoff rejects immediately with an abort error.
- All fetches go through this wrapper, including bulk requests like batch sends, file uploads and
  `pb.files.download()`.

### Custom fetch

Pass a `fetch` implementation either on the client or per request (the base SDK supports `fetch` in request
options; a per-request `fetch` takes precedence over the client one):

```ts
const pb = new Coronet('https://example.com', { fetch: myFetch });

// Per-request override
await pb.health.check({ fetch: otherFetch });
```

This is how unit tests mock the network.

### `beforeSend` composition

`Coronet` wraps the client's `beforeSend` property so your hook composes with the timeout/retry fetch wrapper
rather than replacing it. You can assign `pb.beforeSend = async (url, options) => ...` before or after creating
other requests; assigning a new hook replaces the previous user hook, and the internal resilient fetch stays
applied to every request.

```ts
pb.beforeSend = async (url, options) => {
  return {
    url,
    options: {
      ...options,
      headers: { ...(options.headers as Record<string, string>), 'X-Trace': '1' },
    },
  };
};
```

The hook may return `{ url, options }` or just `{ options }` (or a full options object), following the base SDK
semantics.

## Services and helpers

```ts
pb.collection('posts');   // CoronetRecordService, cached per collection name/id
pb.admins;                // alias for collection('_superusers')
pb.collections;           // inherited CollectionService
pb.settings;              // inherited SettingsService
pb.logs;                  // inherited LogService
pb.backups;               // inherited BackupService
pb.crons;                 // inherited CronService
pb.health;                // inherited HealthService
pb.realtime;              // inherited RealtimeService
pb.files;                 // CoronetFileService (extends the base FileService)
pb.sql;                   // SqlService (Coronet)
pb.createBatch();         // inherited BatchService
```

## Raw requests, filters and URL building

`pb.send(path, options)`, `pb.filter(raw, params)`, `pb.buildURL(path)` and `pb.buildUrl(path)`,
`pb.files.getURL(...)`, `pb.authStore`, realtime subscriptions, batch requests and admin services are inherited
from the base SDK unchanged. See the [PocketBase JS SDK documentation](https://github.com/pocketbase/js-sdk#readme)
and the [Authentication](auth.md) page.

## Errors

All HTTP errors are `ClientResponseError` instances re-exported from the base SDK:

```ts
import { ClientResponseError } from '@nimcoronet/sdk';

try {
  await pb.collection('posts').getOne('missing');
} catch (err) {
  if (err instanceof ClientResponseError) {
    console.log(err.status, err.message, err.response, err.data);
    console.log('network?', err.isNetworkError, 'aborted?', err.isAbort);
  }
}
```
