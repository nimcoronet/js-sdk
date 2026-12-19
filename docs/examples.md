# Examples

The repository ships runnable examples under `examples/` (in development alongside the integration suite).

## Node quickstart

`examples/node-quickstart.mjs` is a small Node.js script (~40 lines) that runs against a live server:

- checks server health (`pb.health.check()`)
- signs in (`pb.collection('users').authWithPassword(...)`, falling back to the anonymous auth flow)
- iterates records with `pb.collection('posts').iterate()` (or the configured collection)
- starts a live query with `live()` and prints updates for 3 seconds before unsubscribing

It reads the server URL from `CORONET_URL` (default `http://127.0.0.1:8090`):

```bash
CORONET_URL=http://127.0.0.1:8090 node examples/node-quickstart.mjs
```

It uses the built SDK or imports `coronet` from the repository; run `npm run build` first if the script loads
`dist/`. The target collection must contain some records for the listing/live query to show data.

## Live todos (browser)

`examples/live-todos/` is a dependency-free single-page app (two ES modules, `index.html` + `app.js`) served
straight from the repository:

- Import map maps `coronet` to `../../dist/index.mjs` and `pocketbase` to
  `../../node_modules/pocketbase/dist/pocketbase.es.mjs` (no bundler needed).
- Supports **Continue as guest** using Coronet's anonymous auth (`authAnonymously()`) and email/password sign
  up / sign in (`create()` + `authWithPassword()`).
- Shows a todo list driven by `pb.collection('todos').live()` — adding, toggling `done`, and deleting items
  update through the live query without manual refresh.
- Displays the realtime connection status and notices when the EventSource connection reconnects (the live query
  refetches on `PB_CONNECT`).
- `examples/live-todos/setup.mjs` idempotently creates the `todos` collection (with rules scoped to
  `user = @request.auth.id`, a `user` relation to `users`, `title` text and `done` bool) given superuser
  credentials via environment variables.
- `examples/live-todos/README.md` documents the exact setup and run commands.

### Running the live todos app

1. Build the SDK:

   ```bash
   npm run build
   ```

2. Start a server with anonymous auth enabled (PocketBase works too, without guest sign-in). For example with
   Coronet:

   ```bash
   coronet serve --http=127.0.0.1:8090 --dir=./coronet-data --anonymousAuth=users
   ```

   Add `--origins=http://127.0.0.1:5173` (or the appropriate CORS/origins setting) if the browser reports CORS
   errors for the serving origin.

3. Create the superuser and run the setup script to create the `todos` collection:

   ```bash
   coronet superuser upsert admin@example.com 1234567890 --dir=./coronet-data
   CORONET_URL=http://127.0.0.1:8090 \
   CORONET_ADMIN_EMAIL=admin@example.com \
   CORONET_ADMIN_PASSWORD=1234567890 \
   node examples/live-todos/setup.mjs
   ```

4. Serve the repository root as static files and open the app:

   ```bash
   python3 -m http.server 5173
   # open http://127.0.0.1:5173/examples/live-todos/
   ```

5. Sign in (or continue as guest), add todos, and watch updates appear live. Stop and restart the server to see
   the client reconnect and refetch.

See `examples/live-todos/README.md` for the authoritative setup instructions.
