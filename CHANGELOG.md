# Changelog

## 0.1.1

- Published on npm as **`@nimcoronet/sdk`** (`npm install @nimcoronet/sdk`, `import Coronet from '@nimcoronet/sdk'`).
  npm rejected the unscoped name `coronet` as too similar to an existing package; 0.1.0 was never on npm. No code
  changes.

## 0.1.0

Initial release of the Coronet JS SDK.

- `Coronet` client extending the official PocketBase JS SDK `Client` (subclass + full named-export re-exports),
  with the options constructor `new Coronet(url, { authStore, lang, timeout, retry, fetch })` and the PocketBase
  positional signature `new Coronet(url, authStore?, lang?)`.
- Per-request `timeout` (aborts with `ClientResponseError` `isAbort = true`) and configurable `retry` policy with
  exponential backoff + full jitter, `Retry-After` (seconds or HTTP date), network-error retries and
  method/status allowlists.
- `beforeSend` hook composition with the resilient fetch wrapper and a client-wide custom `fetch`.
- Anonymous authentication: `collection.authAnonymously()`, `collection.upgradeAnonymous(data, options?)` and the
  `pb.isAnonymous` getter.
- Live queries: `collection.live(options, callback)` with server-evaluated refetches, debounce, `PB_CONNECT`
  reconnect refetch and a `LiveQuery` handle (`items`, `refresh()`, `unsubscribe()`).
- Pagination iterator: `collection.iterate({ batch, filter, sort, expand, fields, ... })` using `skipTotal: true`.
- SQL console (`pb.sql.query(sql, options?)` → `POST /api/sql`) and OpenAPI (`pb.openapi(options?)` →
  `GET /api/openapi.json`).
- File downloads: `pb.files.download(record, filename, { token, thumb, range })` returning a `Blob` with `Range`
  header support; `CoronetFileService` extends the inherited `FileService`.
- Multi-tenancy helpers: `Coronet.forTenant(hostUrl, slug, { mode })`, `buildTenantUrl`,
  `isValidTenantSlug` and the `TenantsControl` client (`health`, `list`, `get`, `create`, `delete`, `suspend`,
  `resume`, `migrate`).
- Typed client pattern compatible with `coronet typegen --lang=ts`.
- Fixes a realtime race in the base SDK (pocketbase 0.26.x): a subscription made while the first subscriptions
  request is still in flight was never sent to the server, so it silently got no events (this broke live queries
  started right after another subscription). Coronet resubmits unsent subscriptions after every `subscribe()`.
- Unit tests (Vitest, mocked `fetch`), integration tests against Coronet and PocketBase behind
  `scripts/integration.sh`, Node quickstart and browser live-todos examples.
- Documentation site (MkDocs Material), README, changelog and CI/Pages workflows.
