# Admin services

Admin endpoints require a superuser token. The inherited admin services send the current `pb.authStore.token` as
`Authorization`; the server validates it.

```ts
const superuser = await pb.collection('_superusers').authWithPassword('admin@example.com', '1234567890');
```

All inherited services from the official SDK remain available unchanged: `pb.collections`, `pb.settings`,
`pb.logs`, `pb.backups`, `pb.crons`, `pb.health`, `pb.batch`/`pb.createBatch()` and `pb.admins` (alias for
`pb.collection('_superusers')`). See the
[PocketBase JS SDK README](https://github.com/pocketbase/js-sdk#readme) for those APIs.

## SQL console (`pb.sql`)

Coronet exposes a superuser-only SQL console endpoint at `POST /api/sql`. `Coronet` exposes it as `pb.sql.query()`.

```ts
const result = await pb.sql.query('SELECT id, title FROM posts LIMIT 5');
console.log(result.execTime);       // milliseconds
console.log(result.affectedRows);   // 0 for row-returning queries
result.columns.forEach((col) => {
  console.log(`${col.name}:${col.type} nullable=${col.nullable}`);
});
result.rows.forEach((row) => console.log(row.join(' | ')));

const write = await pb.sql.query("UPDATE posts SET published = 1");
console.log('Updated', write.affectedRows, 'rows');
```

Signature:

```ts
pb.sql.query(sql: string, options?: CommonOptions): Promise<SqlResult>
```

Sends `{ query: sql }` as JSON to `POST /api/sql` (forwards options such as `headers`, `query`, `fields`).
Response shape:

```ts
interface SqlResult {
  execTime: number;
  affectedRows: number;
  columns: Array<{ name: string; type: string; nullable: boolean }>;
  rows: Array<Array<string | null>>;
}
```

- Write statements (`INSERT`, `CREATE`, `UPDATE`, `DELETE`, `DROP`, `DETACH`, `ALTER`, `REPLACE`) run in a
  transaction; `columns` and `rows` are empty and `affectedRows` reports the last change count.
- Row-returning queries return `columns` and `rows` (cells are strings or `null`), capped at 1000 rows.
- Errors are `ClientResponseError`s (400 validation/execution errors, 401/403 auth errors).

See the [Coronet SQL API guide](https://nimcoronet.github.io/coronet/wiki/api/sql/) for request validation,
size limits, timeout and exact error messages.

## OpenAPI (`pb.openapi()`)

```ts
const spec = await pb.openapi();          // object (parsed JSON)
console.log(spec.openapi, spec.paths);

const filtered = await pb.openapi({ fields: 'openapi,paths' });
```

`pb.openapi(options?)` sends `GET /api/openapi.json` and returns the parsed OpenAPI document object.

## Collections, settings, logs, backups, crons and health

These services are inherited unchanged:

```ts
// Collections
const collections = await pb.collections.getList(1, 50);
const users = await pb.collections.getOne('users');
const created = await pb.collections.create({
  name: 'notes',
  type: 'base',
  listRule: '',
  viewRule: '',
  createRule: '',
  updateRule: '',
  deleteRule: '',
});

// Settings
const settings = await pb.settings.getAll();
await pb.settings.update({ meta: { appName: 'My App' } });

// Logs
const logs = await pb.logs.getList(1, 30, { filter: 'level >= 8', sort: '-created' });
const stats = await pb.logs.getStats();

// Backups
const backups = await pb.backups.getFullList();
const url = pb.backups.getDownloadURL(await pb.files.getToken(), backups[0].key);

// Crons
const jobs = await pb.crons.getFullList();
await pb.crons.run(jobs[0].id);

// Health
const health = await pb.health.check();
```

## Batch and realtime

Inherited from the base SDK:

```ts
const batch = pb.createBatch();
batch.collection('posts').create({ title: 'First' });
batch.collection('posts').update('RECORD_ID', { title: 'Updated' });
batch.collection('posts').delete('OTHER_RECORD_ID');
const results = await batch.send(); // Array<{ status, body }>

const unsub = await pb.collection('posts').subscribe('*', (event) => {
  console.log(event.action, event.record.id);
});
unsub();
```

Live queries built on top of realtime are documented in [Live queries](live-queries.md).
