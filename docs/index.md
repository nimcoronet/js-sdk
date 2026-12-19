# Coronet JS SDK

The official PocketBase JS SDK **plus** Coronet's extensions and quality-of-life
features, in one package. `coronet` extends the official [`pocketbase`](https://www.npmjs.com/package/pocketbase)
client instead of forking it: `Coronet` is a subclass of PocketBase's `Client` and the package re-exports every
named export of the base SDK, so everything the official SDK does keeps working unchanged against both
[Coronet](https://github.com/nimcoronet/coronet) and PocketBase v0.23+ servers.

- Package: `coronet` on npm
- Repository: <https://github.com/nimcoronet/js-sdk>
- License: [MIT](https://github.com/nimcoronet/js-sdk/blob/main/LICENSE)

## What Coronet adds

| Feature | Official `pocketbase` SDK | `coronet` |
| --- | --- | --- |
| Records, auth, realtime, files, batch, admin services, `send()`, `filter()` | Yes | Inherited unchanged |
| Anonymous auth (`authAnonymously()`, `upgradeAnonymous()`, `isAnonymous`) | No | Yes (Coronet-only endpoints) |
| Multi-tenancy helpers (`Coronet.forTenant()`, `TenantsControl`) | No | Yes |
| Live queries (`collection.live()` with debounce and reconnect refetch) | No | Yes |
| Lazy pagination iterator (`collection.iterate()`) | No | Yes |
| SQL console (`pb.sql.query()`) and OpenAPI (`pb.openapi()`) | No | Yes |
| File downloads as `Blob` with `Range` support (`pb.files.download()`) | Manual `fetch` | Yes |
| Request timeout (`timeout`) and retry policy (`retry`, `Retry-After`) | No | Yes |
| Typed client pattern compatible with `coronet typegen --lang=ts` | Partial | Documented, generic-friendly |
| Custom `fetch` on the client (`new Coronet(url, { fetch })`) | Per request only | Yes |

## Compatibility

| Server | Status |
| --- | --- |
| Coronet | Supported, including anonymous auth, SQL console, OpenAPI and multi-tenancy extensions |
| PocketBase v0.23+ | Supported using the standard PocketBase API paths |

!!! note "Coronet extensions"
    `authAnonymously()`, `upgradeAnonymous()`, `pb.isAnonymous`, `pb.sql.query()` and the multi-tenancy helpers
    are Coronet-only. Against PocketBase, use the regular inherited auth flows and skip those methods. Everything
    else (records, live queries, iterator, timeouts, retries, `pb.openapi()`, file downloads with `Range`)
    works against both servers.

## Requirements

- Node.js 18+ (also works in browsers, Deno, Bun, and React Native)
- `pocketbase` `^0.26.9` is installed automatically as a dependency
- Only standard `fetch`, `EventSource`, `AbortController` and `setTimeout` are used at runtime

## Installation

```bash
npm install @nimcoronet/sdk
```

See [Installation](installation.md) for pnpm, yarn, bun, Deno, browsers via import map/CDN, and React Native notes.

## Quick start

```ts
import Coronet from '@nimcoronet/sdk';

const pb = new Coronet('https://example.com');

// Anonymous sign-in (Coronet extension)
await pb.collection('users').authAnonymously();
console.log('Guest:', pb.isAnonymous, pb.authStore.record?.id);

// Live query: server-evaluated filter/sort, debounced refetch on realtime events
const live = await pb.collection('posts').live(
  { filter: 'published = true', sort: '-created', perPage: 20 },
  (items, change) => {
    console.log(change?.action, change?.record?.id, items);
  },
);

// Later
await live.unsubscribe();
```

## Features

- **Anonymous auth** — `authAnonymously()` creates and signs in a guest record, `upgradeAnonymous()` turns it into
  an email/password account in place, `pb.isAnonymous` reports the current state.
- **Live queries** — `pb.collection(name).live(options, callback)` returns a `LiveQuery` with `items`,
  `refresh()` and `unsubscribe()`.
- **Pagination iterator** — `pb.collection(name).iterate(options)` lazily walks pages with `skipTotal: true`.
- **Resilient requests** — per-request `timeout` and a configurable `retry` policy with exponential backoff, full
  jitter, `Retry-After` support and network-error retries.
- **Multi-tenancy** — `Coronet.forTenant(hostUrl, slug, { mode })` builds path- or subdomain-routed clients;
  `TenantsControl` drives the operator control plane.
- **Admin extras** — `pb.sql.query(sql)` (`POST /api/sql`), `pb.openapi()` (`GET /api/openapi.json`) and all
  inherited admin services.
- **Files** — `pb.files.download(record, filename, { token, thumb, range })` returns a `Blob` and supports HTTP
  `Range` requests.
- **Typed client** — use generated types from `coronet typegen --lang=ts` with the `TypedCoronet` pattern.

## Documentation

- [Documentation site](https://nimcoronet.github.io/js-sdk/)
- [Installation](https://nimcoronet.github.io/js-sdk/installation/)
- [Client options, timeout, retry and hooks](https://nimcoronet.github.io/js-sdk/client/)
- [Migrating from the `pocketbase` package](https://nimcoronet.github.io/js-sdk/migrating/)
- [Authentication](https://nimcoronet.github.io/js-sdk/auth/)
- [Anonymous auth](https://nimcoronet.github.io/js-sdk/anonymous-auth/)
- [Records and the pagination iterator](https://nimcoronet.github.io/js-sdk/records/)
- [Live queries](https://nimcoronet.github.io/js-sdk/live-queries/)
- [Files](https://nimcoronet.github.io/js-sdk/files/)
- [Multi-tenancy](https://nimcoronet.github.io/js-sdk/multi-tenancy/)
- [Admin services](https://nimcoronet.github.io/js-sdk/admin/)
- [Examples](https://nimcoronet.github.io/js-sdk/examples/)
- [Testing](https://nimcoronet.github.io/js-sdk/testing/)

## Related links

- [Coronet repository](https://github.com/nimcoronet/coronet)
- [Coronet documentation](https://nimcoronet.github.io/coronet/)
- [Coronet anonymous auth](https://nimcoronet.github.io/coronet/wiki/concepts/anonymous-auth/)
- [Coronet multi-tenancy](https://nimcoronet.github.io/coronet/wiki/concepts/multi-tenancy/)
- [Coronet type generation](https://nimcoronet.github.io/coronet/wiki/library/typegen/)
- [Official PocketBase JS SDK](https://github.com/pocketbase/js-sdk)
- [PocketBase JS SDK documentation](https://github.com/pocketbase/js-sdk#readme)
