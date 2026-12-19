# Testing

## Unit tests and type checking

Unit tests use [Vitest](https://vitest.dev/) and mock `fetch` (through the client's `fetch` option or per-request
`fetch`), so they run without a server. They cover anonymous auth, client options/timeout/`beforeSend`
composition, retry policy (`Retry-After`, jitter bounds, method/status filtering), tenant URL building and slug
validation, `TenantsControl` requests, lazy pagination iteration, live query refetch/debounce/reconnect,
SQL console, OpenAPI, file download `Range` headers and the typed client pattern.

```bash
npm test        # vitest run (unit tests only)
npm run typecheck  # tsc --noEmit
npm run build   # tsup -> dist/ (ESM + CJS + .d.ts)
```

`npm test` runs `vitest run`, which picks up the unit tests under `test/unit/`. `npm run test:integration` runs
the separate integration suite.

## Integration tests

Integration tests live under `test/integration/` and are skipped unless `CORONET_URL` and/or `POCKETBASE_URL` is
set. Each suite runs against the configured server(s). They exercise health, CRUD + filter + expand,
email/password auth, realtime create events, a live query seeing a new record, iterating more records than the
batch size, file upload + ranged download, and (Coronet only) anonymous auth + upgrade. Superuser credentials
come from `CORONET_ADMIN_EMAIL` / `CORONET_ADMIN_PASSWORD` (defaults `admin@example.com` / `1234567890`).

Run them directly against already-running servers:

```bash
CORONET_URL=http://127.0.0.1:8090 npm run test:integration
POCKETBASE_URL=http://127.0.0.1:8091 npm run test:integration
```

### Integration helper script

`scripts/integration.sh` starts fresh Coronet (with `--anonymousAuth=users`) and reference PocketBase instances
on free ports in `8700-8749`, uses temporary data directories, creates superusers through each server's CLI, runs
the integration tests against each server, and stops both servers. Its exit code reflects test failures.

```bash
CORONET_BIN=../nimbase/tmp/coronet-dev \
PB_BIN=../nimbase/tmp/pocketbase-ref \
./scripts/integration.sh
```

Environment overrides:

| Variable | Default | Description |
| --- | --- | --- |
| `CORONET_BIN` | `../nimbase/tmp/coronet-dev` | Coronet server binary |
| `PB_BIN` | `../nimbase/tmp/pocketbase-ref` | Reference PocketBase binary |
| `CORONET_ADMIN_EMAIL` | `admin@example.com` | Superuser email created in both servers |
| `CORONET_ADMIN_PASSWORD` | `1234567890` | Superuser password created in both servers |

Anonymous-auth tests run only against Coronet, since the anonymous endpoints are a Coronet extension.

## CI

`.github/workflows/ci.yml` runs `npm ci`, `npm run typecheck`, `npm test` and `npm run build` on Node 20, 22 and
24 (the dev tools need Node 20+), a `node18-runtime` job that builds on Node 22 and then imports the ESM and CJS
builds on Node 18 (the minimum the published package supports), plus a `pack` job that runs `npm pack --dry-run` and verifies the tarball only contains `dist/`, `README.md`,
`LICENSE`, `CHANGELOG.md` and `package.json`. `.github/workflows/pages.yml` builds and deploys this documentation
site with MkDocs.
