# Anonymous auth (Coronet extension)

Coronet can sign in anonymous users on an auth collection. The SDK exposes this extension on every record service
as `authAnonymously()` and `upgradeAnonymous()`, and on the client as the `pb.isAnonymous` getter.

!!! note "Coronet only"
    These methods call Coronet's `/api/collections/{collection}/auth-anonymous` and
    `/api/collections/{collection}/upgrade-anonymous` endpoints. They are not part of PocketBase; use the regular
    auth flows when targeting PocketBase.

Enable anonymous auth on the server for the target auth collection, for example by starting Coronet with
`--anonymousAuth=users`. The collection must be an auth collection and must not use MFA. See the
[Coronet anonymous auth guide](https://nimcoronet.github.io/coronet/wiki/concepts/anonymous-auth/) for the
server setup, the added `anonymous` boolean field, rules, retention cleanup and rate limits.

## Sign in anonymously

```ts
import Coronet from '@nimcoronet/sdk';

const pb = new Coronet('https://example.com');
const users = pb.collection('users');

const response = await users.authAnonymously();
console.log(response.token);
console.log(response.record.id);
console.log(response.record.anonymous); // true
console.log(pb.isAnonymous);            // true
```

`authAnonymously(options?)` sends `POST /api/collections/{collection}/auth-anonymous` (no body required) and saves
the returned token and anonymous record to `pb.authStore`, just like `authWithPassword`. It returns the standard
`RecordAuthResponse` (`{ token, record, meta? }`). The options object accepts the usual request options (`headers`,
`query`, `fields`, `expand`, `requestKey`, ...).

The server creates a record with `anonymous = true`, an empty email, `verified = false` and a random password,
through the normal record save path.

## Upgrade to email/password

Later, upgrade the anonymous record to a real email/password account in place:

```ts
const upgraded = await users.upgradeAnonymous({
  email: 'guest@example.com',
  password: 'secret123',
  passwordConfirm: 'secret123',
  name: 'Guest User',        // extra fields are forwarded to the record
});

console.log(upgraded.token);          // fresh token
console.log(upgraded.record.id);      // same record id and data
console.log(upgraded.record.anonymous); // false
console.log(pb.isAnonymous);            // false
```

`upgradeAnonymous(data, options?)` sends `POST /api/collections/{collection}/upgrade-anonymous` with the
`Authorization` header of the current anonymous session and a body containing `email`, `password`,
`passwordConfirm` plus any extra fields you pass. The response is a standard auth response with a fresh token
and the upgraded record (keeping its `id` and data, with `anonymous = false` and the new email). On success the
token and record are saved to `pb.authStore`, replacing the anonymous session.

The three core fields are validated like a normal record create (email format/uniqueness, password length,
`passwordConfirm` match). The old anonymous token stops working because the server rotates the record's
`tokenKey`.

## `pb.isAnonymous`

```ts
pb.isAnonymous // true when pb.authStore.record?.anonymous === true
```

It is `false` when there is no auth record, when the record has no `anonymous` field, or after upgrading or
signing in with any other method.

## Keeping the session alive

An anonymous session ends when its auth token expires. Refresh it periodically with the inherited
`authRefresh()`:

```ts
await users.authRefresh(); // keeps the anonymous session alive and saves the new token
```

## Notes

- Pass an `AsyncAuthStore` (see [Authentication](auth.md)) if you persist the anonymous session across app
  launches; the anonymous token and record are restored like any other auth.
- If the server is PocketBase or Coronet with anonymous auth disabled for the collection, `authAnonymously()`
  rejects with a `ClientResponseError` (for example status 403/404).
