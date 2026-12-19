# Coronet JS SDK

[![npm](https://img.shields.io/npm/v/@nimcoronet/sdk)](https://www.npmjs.com/package/@nimcoronet/sdk)
[![CI](https://github.com/nimcoronet/js-sdk/actions/workflows/ci.yml/badge.svg)](https://github.com/nimcoronet/js-sdk/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A JavaScript/TypeScript client SDK for [Coronet](https://github.com/nimcoronet/coronet) that extends the official
PocketBase JS SDK (`pocketbase`) instead of forking it. Works unchanged against PocketBase v0.23+ servers, and
adds anonymous auth, live queries, pagination iteration, multi-tenancy helpers, retries/timeouts, SQL console,
OpenAPI and ranged file downloads on top.

## Installation

```bash
npm install @nimcoronet/sdk
```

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
  (items, change) => console.log(change?.action, items.length, items),
);

await live.unsubscribe();
```

## Features

- **Drop-in PocketBase SDK**: `Coronet` extends `Client`, re-exports every named export, and keeps all inherited
  behaviours, positional constructor and hooks working.
- **Anonymous auth**: `authAnonymously()`, `upgradeAnonymous()` and `pb.isAnonymous`.
- **Live queries**: `collection.live(options, callback)` with debounce, reconnect refetch and `LiveQuery` handle.
- **Pagination iterator**: `collection.iterate()` lazily pages with `skipTotal: true`.
- **Resilience**: per-request `timeout` and `retry` with jitter, `Retry-After`, network-error retries and a
  custom `fetch`.
- **Multi-tenancy**: `Coronet.forTenant()` (path or subdomain) and `TenantsControl` for the control plane.
- **Admin extras**: `pb.sql.query()`, `pb.openapi()` plus all inherited admin services.
- **Files**: `pb.files.download()` as a `Blob` with `token`, `thumb` and HTTP `Range` support.
- **Typed client**: works with `coronet typegen --lang=ts` via the `TypedCoronet` pattern.

## Links

- [Documentation](https://nimcoronet.github.io/js-sdk/)
- [Coronet repository](https://github.com/nimcoronet/coronet)
- [Coronet documentation](https://nimcoronet.github.io/coronet/)
- [Official PocketBase JS SDK](https://github.com/pocketbase/js-sdk)

## License

[MIT](LICENSE)
