# Live Todos example

A dependency-free single-page app (plain `index.html` + ES module `app.js`)
using the built Coronet JS SDK. It supports "Continue as guest" (anonymous
auth) and email/password sign in, and drives a todo list from
`collection('todos').live()` so adds, toggles and deletes sync in realtime
across tabs. It also shows when the realtime connection reconnects.

## 1. Build the SDK

From the repository root:

```bash
npm install
npm run build
```

## 2. Start Coronet with anonymous auth

The example's guest button uses the `users` auth collection, so start Coronet
with anonymous auth enabled for `users`:

```bash
coronet serve --http=127.0.0.1:8090 --dir=./pb_data --anonymousAuth=users
```

Create a superuser if you don't have one yet:

```bash
coronet superuser upsert admin@example.com 1234567890 --dir=./pb_data
```

If the browser reports a CORS error, add the page origin:

```bash
coronet serve --http=127.0.0.1:8090 --dir=./pb_data --anonymousAuth=users \
  --origins=http://127.0.0.1:5173
```

## 3. Create the `todos` collection

The `todos` collection is a base collection with:

- `user` — single relation to `users` (required)
- `text` — required text
- `done` — bool

All API rules are `user = @request.auth.id` (list, view, create, update and
delete).

Create it idempotently from the command line with the setup script:

```bash
CORONET_URL=http://127.0.0.1:8090 \
CORONET_ADMIN_EMAIL=admin@example.com \
CORONET_ADMIN_PASSWORD=1234567890 \
  node examples/live-todos/setup.mjs
```

(You can also create it by hand in the admin UI with the fields and rules
above.)

## 4. Serve the repository root

From the repository root:

```bash
python3 -m http.server 5173
```

Then open <http://127.0.0.1:5173/examples/live-todos/>.

The page defaults to a Coronet server at `http://127.0.0.1:8090`. To use a
different URL, append `?url=http://127.0.0.1:8090` (or set
`window.CORONET_URL` before loading `app.js`).
