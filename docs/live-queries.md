# Live queries

`collection.live(options, callback)` turns the base SDK's raw realtime subscription into a server-evaluated list
that stays in sync. Every realtime event triggers a debounced refetch with the same list options, so filters,
sorts, expanded relations and API rules always come from the server.

```ts
const live = await pb.collection('posts').live(
  {
    filter: 'published = true',
    sort: '-created',
    expand: 'author',
    fields: 'id,title,author',
    perPage: 20,   // default 200
    debounce: 50,  // milliseconds, default 50
  },
  (items, change) => {
    console.log('items:', items);
    if (change) console.log('triggered by:', change.action, change.record.id);
  },
);

// The latest items are also available synchronously
console.log(live.items);

// Force an immediate refetch
await live.refresh();

// Stop listening and clear pending timers
await live.unsubscribe();
```

## Options

`LiveQueryOptions` extends the base SDK's `RecordListOptions` and accepts all standard list options (`filter`,
`sort`, `expand`, `fields`, `query`, `headers`, ...) plus:

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `perPage` | `number` | `200` | Page size fetched with `getList(1, perPage, ...)` |
| `debounce` | `number` | `50` | Debounce window in milliseconds for realtime-triggered refetches |

## Semantics

- **Initial load**: calls `getList(1, perPage, ...)` with your list options. The promise resolves after the
  initial fetch and the realtime subscriptions are established.
- **Server-evaluated**: on any realtime event for the collection, it refetches page 1 with `perPage` and the same
  filter/sort/expand/fields options. Data mutations are never applied locally; the server stays the source of
  truth, so API rules, computed fields and relations stay correct.
- **Debounce**: multiple events arriving within `debounce` ms coalesce into a single refetch. The callback
  receives the last event as `change` (`{ action, record }`, from `RecordSubscription`).
- **Callback**: invoked after each successful refetch with `(items, change?)`. `change` is `undefined` for the
  initial load, manual `refresh()` and reconnect refetches.
- **Reconnect**: besides subscribing to `'*'` record events, the query subscribes to the base SDK's
  `PB_CONNECT` realtime handshake event (via `pb.realtime.subscribe('PB_CONNECT', ...)`) and schedules a refetch
  on every reconnect, so events missed while disconnected are picked up. The base SDK also resubscribes its own
  subscriptions on reconnect.
- **Cost per event**: the realtime subscription is a single `'*'` subscription; each event (or burst within the
  debounce window) costs one `getList` request.
- **`perPage` cap**: a live query only ever holds the first page of at most `perPage` items (default 200). It is
  not an infinite stream; use a larger `perPage` or paginate separately if you need more.
- **Errors**: a failed background refetch is swallowed so the live query stays alive and keeps `live.items` at
  the last good value; the next event or `refresh()` retries. The initial `load()` and `refresh()` reject on
  error.
- **`unsubscribe()`**: stops the realtime subscriptions, clears any pending debounce timer and is idempotent.
  Callbacks/in-flight refetches after unsubscribe do not invoke the callback.

## The `LiveQuery` handle

```ts
interface LiveQuery<T> {
  readonly items: T[];
  refresh(): Promise<T[]>;
  unsubscribe(): Promise<void>;
}
```

- `items` — the latest successfully fetched page.
- `refresh()` — immediately refetches, updates `items`, invokes the callback with no `change`, and resolves with
  the new items.
- `unsubscribe()` — removes both realtime subscriptions and cancels pending work.

## Typing

```ts
interface Post {
  id: string;
  title: string;
}

const live = await pb
  .collection<Post>('posts')
  .live({ filter: 'published = true' }, (items, change) => {
    items.forEach((post) => console.log(post.title));
  });
```

With the `TypedCoronet` pattern (see [Records](records.md#typed-client)) the record type is inferred from the
collection overload for `live()`, `iterate()`, `getList()` and the other inherited methods.

## Realtime reliability fix

The official SDK (pocketbase 0.26.x) has a race: a `subscribe()` made while the first subscriptions request is
still in flight is registered locally but never sent to the server, so it receives no events. A live query started
right after another subscription (for example a `PB_CONNECT` status listener) hits it. The Coronet client resubmits
any unsent subscriptions after every `subscribe()`, so live queries and plain `subscribe()` calls always reach the
server.
