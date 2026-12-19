# Files

`pb.files` is a `CoronetFileService` that extends the official `FileService` in place, preserving all inherited
helpers (`getURL`, the deprecated `getUrl` alias, `getToken`) and adding `download()`.

## Building file URLs

```ts
const record = await pb.collection('posts').getOne('RECORD_ID');
const filename = record.attachment;

const url = pb.files.getURL(record, filename);
const thumbUrl = pb.files.getURL(record, filename, { thumb: '100x100' });
const downloadUrl = pb.files.getURL(record, filename, { download: true });
```

`getURL(record, filename, queryParams?)` builds an absolute URL using `record.collectionId` (falling back to
`record.collectionName`) and `record.id`:

```text
{baseURL}/api/files/{collection}/{recordId}/{filename}
```

Supported `FileOptions` query parameters are `thumb`, `download` and the standard common/query options
understood by the base SDK.

## Downloading files

`download(record, filename, options?)` fetches a record file through the client's configured `fetch`, timeout
and retry policy and resolves with a `Blob`.

```ts
const blob = await pb.files.download(record, record.attachment);
const thumbBlob = await pb.files.download(record, record.attachment, { thumb: '200x200' });
const privateBlob = await pb.files.download(record, record.attachment, { token: await pb.files.getToken() });

// Partial download using an HTTP Range header
const head = await pb.files.download(record, record.attachment, { range: [0, 1023] }); // Range: bytes=0-1023
const tail = await pb.files.download(record, record.attachment, { range: [1024] });    // Range: bytes=1024-
```

Options (`FileDownloadOptions`):

| Option | Type | Description |
| --- | --- | --- |
| `token` | `string` | Appended as the `token` query parameter (short-lived file token) |
| `thumb` | `string` | Thumbnail size appended as the `thumb` query parameter |
| `range` | `[number, number?]` | Byte range sent as `Range: bytes=start-end` or `Range: bytes=start-` when `end` is omitted |

`Range` requests are supported by both Coronet and PocketBase; servers may answer `206 Partial Content` or `200`.
Non-2xx responses reject with a `ClientResponseError` carrying the status and parsed JSON error body (or an
empty object when the body is not JSON). Network failures and timeouts are wrapped as `ClientResponseError` too.

## Private file tokens

```ts
const privateToken = await pb.files.getToken();
```

`getToken(options?)` (inherited) sends `POST /api/files/token` with the current auth state and returns the
short-lived file access token string. Pass it to `getURL()` or `download()` via `token`, or use it for protected
files when API rules require auth.

## Uploading files

Uploads use the inherited `create` / `update` methods with `FormData` / `File` bodies (multipart/form-data),
exactly like the official SDK:

```ts
const form = new FormData();
form.append('title', 'Photo');
form.append('photo', new Blob([bytes], { type: 'image/jpeg' }), 'photo.jpg');

const created = await pb.collection('posts').create(form);
```

Batch file uploads and raw `pb.send(..., { files })` are inherited unchanged as well.
