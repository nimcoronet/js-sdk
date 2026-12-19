# Migrating from the `pocketbase` package

`coronet` is a drop-in superset of the official PocketBase JS SDK. `Coronet` extends the base `Client` class and
re-exports all of its named exports, so migrating is a one-line import change.

## Swap the import

=== "Before"

    ```ts
    import PocketBase, { ClientResponseError, LocalAuthStore } from 'pocketbase';

    const pb = new PocketBase('https://example.com', new LocalAuthStore(), 'en-US');
    ```

=== "After"

    ```ts
    import Coronet, { ClientResponseError, LocalAuthStore } from '@nimcoronet/sdk';

    const pb = new Coronet('https://example.com', new LocalAuthStore(), 'en-US');
    ```

You can also keep the name `PocketBase` if you prefer:

```ts
import Coronet from '@nimcoronet/sdk';
const PocketBase = Coronet;
```

## Everything inherited keeps working

All official SDK methods and behaviours are unchanged:

- `collection(name)` returns a `CoronetRecordService` (a subclass of `RecordService`) cached per collection name,
  so all CRUD, auth, realtime and batch methods work as before.
- Positional constructor `new Coronet(url, authStore?, lang?)` is supported alongside the options object form
  `new Coronet(url, { authStore?, lang?, timeout?, retry?, fetch? })`.
- Named exports are re-exported: `ClientResponseError`, `BaseAuthStore`, `LocalAuthStore`, `AsyncAuthStore`,
  `RecordService`, `FileService`-based `pb.files`, `RecordModel` types and the rest of the `pocketbase` package.
- `beforeSend` hooks, `pb.send()`, `pb.filter()`, `pb.buildURL()`, admin services (`pb.collections`,
  `pb.settings`, `pb.logs`, `pb.backups`, `pb.crons`, `pb.health`), batch requests and realtime subscriptions are
  inherited unchanged.

```ts
import Coronet, { ClientResponseError, LocalAuthStore } from '@nimcoronet/sdk';

const store = new LocalAuthStore('my_app_auth');
const pb = new Coronet('https://example.com', { authStore: store, lang: 'en-US' });

try {
  const page = await pb.collection('posts').getList(1, 20, { filter: 'published = true' });
  console.log(page.items);
} catch (err) {
  if (err instanceof ClientResponseError) {
    console.error(err.status, err.message);
  }
}
```

## What changes in behaviour

Nothing changes unless you opt in with the new options or call the new methods:

- `pb.files` is upgraded in place to a `CoronetFileService`; inherited `getURL()`, `getUrl()` and `getToken()`
  behave identically, and `download()` is added.
- `pb.collection(name)` returns `CoronetRecordService` instances cached per name. All inherited methods behave the
  same and are joined by `authAnonymously()`, `upgradeAnonymous()`, `live()` and `iterate()`.
- `beforeSend` assignments are composed with the internal timeout/retry fetch wrapper instead of replacing it.
- `timeout`, `retry` and the custom `fetch` client option are disabled unless configured.

The [PocketBase JS SDK README](https://github.com/pocketbase/js-sdk#readme) remains the reference for all inherited
APIs and authentication flows.
