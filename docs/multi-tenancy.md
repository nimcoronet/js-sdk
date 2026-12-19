# Multi-tenancy

Coronet can serve many independent tenants from subdomains or a `/t/<slug>` path prefix. The SDK provides helpers
for building tenant clients and for operating the control plane.

See the [Coronet multi-tenancy guide](https://nimcoronet.github.io/coronet/wiki/concepts/multi-tenancy/) for
server concepts, routing modes, isolation and caveats.

## Tenant clients with `Coronet.forTenant`

```ts
import Coronet from '@nimcoronet/sdk';

// Path mode (default): https://example.com/t/acme
const acme = Coronet.forTenant('https://example.com', 'acme');
console.log(acme.baseURL); // "https://example.com/t/acme"

// Subdomain mode: https://acme.example.com
const globex = Coronet.forTenant('https://example.com', 'globex', { mode: 'subdomain' });
console.log(globex.baseURL); // "https://globex.example.com"

// Client options pass through alongside mode
const acme2 = Coronet.forTenant('https://example.com', 'acme', {
  mode: 'path',
  timeout: 10_000,
  retry: { attempts: 2 },
  authStore: myStore,
  lang: 'en-US',
});
```

`forTenant(hostUrl, slug, options?)` accepts all [`CoronetOptions`](client.md#options) plus:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | `'path' \| 'subdomain'` | `'path'` | Tenant URL routing mode |

- **Path mode** builds `<host>/t/<slug>`, preserving any existing path prefix and stripping trailing slashes
  (`https://example.com/` → `https://example.com/t/acme`).
- **Subdomain mode** puts the slug in front of the host name, keeping port and scheme
  (`http://localhost:8090` → `http://acme.localhost:8090`).
- Query strings and hashes on the host URL are cleared.

### Slug validation

Slugs are validated like the Coronet server via `isValidTenantSlug(slug)` and `buildTenantUrl(hostUrl, slug, mode)`:

- 1–63 lower-case letters, digits and hyphens (`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`)
- must start and end with a letter or digit
- reserved names are rejected: `www`, `api`, `admin`, `control`, `t`, `_`

`forTenant` and `buildTenantUrl` throw on an invalid slug or mode.

```ts
import { buildTenantUrl, isValidTenantSlug } from '@nimcoronet/sdk';

isValidTenantSlug('acme'); // true
isValidTenantSlug('api');  // false (reserved)
buildTenantUrl('https://example.com', 'acme');            // "https://example.com/t/acme"
buildTenantUrl('https://example.com', 'acme', 'subdomain'); // "https://acme.example.com"
```

Each tenant should get its own `Coronet` instance (and its own auth store) so tokens, realtime subscriptions and
cached collection services stay isolated. In browser path mode on one origin, localStorage is shared across
paths; the server rejects cross-tenant tokens, so use separate store keys or subdomain mode.

## Control plane: `TenantsControl`

The optional control plane manages tenants over a small HTTP API. `TenantsControl` sends
`Authorization: Bearer <token>` on every request except `health()`, and surfaces errors as
`ClientResponseError`.

```ts
import { TenantsControl, ClientResponseError } from '@nimcoronet/sdk';

const control = new TenantsControl('http://127.0.0.1:8099', process.env.CORONET_CONTROL_TOKEN!);

console.log(await control.health()); // { status, open, total } — no token sent

const tenants = await control.list(); // { items: TenantInfo[] }
const acme = await control.get('acme'); // TenantInfo

const created = await control.create({
  slug: 'globex',
  superuserEmail: 'admin@globex.test',
  superuserPassword: 'secret12345',
}); // { slug, url, installerUrl? }

await control.suspend('globex'); // its public URLs answer 503
await control.resume('globex');

const result = await control.migrate(); // { ok: string[], failed: Array<{ slug, error }> }

await control.delete('globex');

try {
  await control.get('missing');
} catch (err) {
  if (err instanceof ClientResponseError) {
    console.log(err.status, err.message);
  }
}
```

Options and API:

```ts
new TenantsControl(controlUrl, token, { fetch?: typeof fetch })
```

| Method | Request | Returns |
| --- | --- | --- |
| `health()` | `GET /health` (no auth) | `TenantHealth` (`{ status, open, total }`) |
| `list()` | `GET /tenants` | `TenantList` (`{ items: TenantInfo[] }`) |
| `get(slug)` | `GET /tenants/{slug}` | `TenantInfo` (`{ slug, open, lastUsed, url, suspended }`) |
| `create({ slug, superuserEmail?, superuserPassword? })` | `POST /tenants` (JSON) | `TenantCreateResponse` (`{ slug, url, installerUrl? }`) |
| `delete(slug)` | `DELETE /tenants/{slug}` | `void` |
| `suspend(slug)` | `POST /tenants/{slug}/suspend` | `void` |
| `resume(slug)` | `POST /tenants/{slug}/resume` | `void` |
| `migrate()` | `POST /migrate` | `TenantMigrateResult` (`{ ok, failed }`) |

The control plane requires the `CORONET_CONTROL_TOKEN` environment variable on the Coronet side and is started
with `coronet tenants serve --control=127.0.0.1:8099`.
