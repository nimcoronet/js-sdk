# Authentication

Coronet inherits every authentication flow and auth store from the official PocketBase JS SDK. Successful auth
calls save the returned token and record to `pb.authStore` automatically, auth refresh/reset/verification/email
change behave the same, and `pb.collection('...')` returns the record service used for all auth methods.

The canonical reference for inherited flows is the
[PocketBase JS SDK README](https://github.com/pocketbase/js-sdk#readme):

- Auth stores: `BaseAuthStore`, `LocalAuthStore`, `AsyncAuthStore`
- `authWithPassword`, `authWithOAuth2`, `authWithOAuth2Code`, `authWithOTP`, `requestOTP`
- `authRefresh`, `requestPasswordReset`, `confirmPasswordReset`, `requestVerification`, `confirmVerification`,
  `requestEmailChange`, `confirmEmailChange`
- `listAuthMethods`, `impersonate`, `authStore.save/clear/isValid/isSuperuser/onChange`
- Superusers through `pb.collection('_superusers')` (or the inherited `pb.admins` alias)

## Quick examples

```ts
import Coronet, { AsyncAuthStore, LocalAuthStore } from '@nimcoronet/sdk';

const pb = new Coronet('https://example.com');

// Email/password sign-in (inherited)
const auth = await pb.collection('users').authWithPassword('user@example.com', 'secret123');
console.log(auth.token, auth.record);

// Email/password sign-up then sign-in (inherited)
await pb.collection('users').create({
  email: 'user@example.com',
  password: 'secret123',
  passwordConfirm: 'secret123',
});
await pb.collection('users').authWithPassword('user@example.com', 'secret123');

// Superuser sign-in
await pb.collection('_superusers').authWithPassword('admin@example.com', '1234567890');
```

Persist sessions in the browser with the inherited `LocalAuthStore` (keyed by name), or in React Native/Node
with `AsyncAuthStore`:

```ts
const pb = new Coronet('https://example.com', {
  authStore: new AsyncAuthStore({
    save: async (serialized) => storage.setItem('coronet_auth', serialized),
    initial: await storage.getItem('coronet_auth'),
    clear: async () => storage.removeItem('coronet_auth'),
  }),
});
```

See the [PocketBase JS SDK README](https://github.com/pocketbase/js-sdk#readme) for the complete inherited auth
API.

## Coronet extensions

On top of the inherited flows, Coronet adds anonymous authentication (a Coronet-only server feature) exposed on
`CoronetRecordService`:

- `pb.collection(collection).authAnonymously(options?)` — `POST /api/collections/{collection}/auth-anonymous`
- `pb.collection(collection).upgradeAnonymous(data, options?)` —
  `POST /api/collections/{collection}/upgrade-anonymous`
- `pb.isAnonymous` — whether the current auth store record is anonymous

See [Anonymous auth](anonymous-auth.md) and the
[Coronet anonymous auth guide](https://nimcoronet.github.io/coronet/wiki/concepts/anonymous-auth/).
