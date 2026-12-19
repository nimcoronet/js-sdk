# Installation

The package is published on npm as **`coronet`**. The only runtime dependency (`pocketbase` `^0.26.9`) is
installed automatically.

## npm

```bash
npm install @nimcoronet/sdk
```

## pnpm

```bash
pnpm add @nimcoronet/sdk
```

## yarn

```bash
yarn add @nimcoronet/sdk
```

## bun

```bash
bun add @nimcoronet/sdk
```

## Deno

Use the `npm:` specifier:

```ts
import Coronet from 'npm:@nimcoronet/sdk';
```

## Browsers (import map or CDN)

`coronet` is ESM-first and ships an ESM build (`dist/index.mjs`) plus a UMD-free CJS build (`dist/index.cjs`) and
TypeScript declarations (`dist/index.d.ts`). For native browser ES modules, map the package names with an import
map:

```html
<script type="importmap">
  {
    "imports": {
      "@nimcoronet/sdk": "https://esm.sh/@nimcoronet/sdk",
      "pocketbase": "https://esm.sh/pocketbase@^0.26.9"
    }
  }
</script>
<script type="module">
  import Coronet from '@nimcoronet/sdk';
  const pb = new Coronet('https://example.com');
  await pb.collection('users').authAnonymously();
</script>
```

Or import straight from the CDN:

```ts
import Coronet from 'https://esm.sh/@nimcoronet/sdk';
```

When loading from a bundler or a local build, map `coronet` to the built file and `pocketbase` to the base SDK's
ESM module (the repository's `examples/live-todos/` does exactly this with an import map pointing at
`../../dist/index.mjs` and `../../node_modules/pocketbase/dist/pocketbase.es.mjs`).

## Node.js

Node.js **18 or newer** is required (`engines.node >= 18`). `Coronet` uses only standard `fetch`,
`EventSource`, `AbortController` and `setTimeout`; no polyfills are needed on Node 18+ for HTTP or file operations.

```ts
import Coronet from '@nimcoronet/sdk';
```

CommonJS works too (the `require` condition resolves to `dist/index.cjs`):

```js
const { Coronet } = require('@nimcoronet/sdk');
```

The official `pocketbase` package's CommonJS build (`pocketbase/cjs`) exports only the client class, not the named
classes (`RecordService`, `BaseAuthStore`, `ClientResponseError`, ...) this SDK extends, so the CJS build of
`coronet` bundles its own copy of the base SDK. Under `require()`, use the classes `coronet` re-exports (for example
`require('@nimcoronet/sdk').ClientResponseError`) for `instanceof` checks rather than mixing in `require('pocketbase/cjs')`.
The ESM build shares the single `pocketbase` dependency.

## React Native

The base SDK relies on `EventSource` for realtime subscriptions, which is not built into React Native. Provide an
`EventSource` polyfill exactly like with the official `pocketbase` SDK (for example `react-native-sse` or
`eventsource`). All other APIs use the standard `fetch`, `AbortController` and `Blob` available in recent React
Native versions. If your runtime lacks `Blob` for file downloads, handle the returned response yourself through
`pb.send()` or pass a custom `fetch` in the client options.

## Requirements

- Node.js 18+, a modern browser, Deno, or Bun
- A working HTTP(S) connection to a Coronet server or PocketBase v0.23+
- Optional: `coronet typegen --lang=ts` output for a typed client (see [Records](records.md#typed-client))
