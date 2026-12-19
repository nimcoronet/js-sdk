import { describe, expect, it, vi } from 'vitest';
import Coronet, { ClientResponseError, CoronetFileService } from '../../src/index';
import { jsonResponse, mockFetch } from './helpers';

describe('pagination iterator', () => {
  function listResponse(items: any[], page = 1, perPage = 2) {
    return jsonResponse({
      page,
      perPage,
      totalItems: 0,
      totalPages: 0,
      items,
    });
  }

  it('fetches pages lazily with skipTotal and stops on a short page', async () => {
    const pages = [
      listResponse([{ id: '1' }, { id: '2' }], 1, 2),
      listResponse([{ id: '3' }, { id: '4' }], 2, 2),
      listResponse([{ id: '5' }], 3, 2),
    ];
    let index = 0;
    const { fetch, calls } = mockFetch(() => pages[index++]);
    const pb = new Coronet('https://example.com', { fetch });
    const service = pb.collection('posts');

    const iterator = service
      .iterate({
        batch: 2,
        filter: 'published = true',
        sort: '-created',
        expand: 'author',
        fields: 'id,title',
      })
      [Symbol.asyncIterator]();

    expect(calls).toHaveLength(0);

    expect(await iterator.next()).toEqual({ value: { id: '1' }, done: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain('/api/collections/posts/records?');
    const firstUrl = new URL(calls[0].url);
    expect(firstUrl.searchParams.get('page')).toBe('1');
    expect(firstUrl.searchParams.get('perPage')).toBe('2');
    expect(firstUrl.searchParams.get('filter')).toBe('published = true');
    expect(firstUrl.searchParams.get('sort')).toBe('-created');
    expect(firstUrl.searchParams.get('expand')).toBe('author');
    expect(firstUrl.searchParams.get('fields')).toBe('id,title');
    expect(firstUrl.searchParams.get('skipTotal')).toBeTruthy();
    expect(calls[0].body).toBeUndefined();

    expect((await iterator.next()).value).toEqual({ id: '2' });
    expect(calls).toHaveLength(1);

    expect((await iterator.next()).value).toEqual({ id: '3' });
    expect(calls).toHaveLength(2);
    expect(new URL(calls[1].url).searchParams.get('page')).toBe('2');
    expect(new URL(calls[1].url).searchParams.get('skipTotal')).toBeTruthy();

    expect((await iterator.next()).value).toEqual({ id: '4' });
    expect((await iterator.next()).value).toEqual({ id: '5' });
    expect(calls).toHaveLength(3);
    expect(new URL(calls[2].url).searchParams.get('page')).toBe('3');

    expect(await iterator.next()).toEqual({ value: undefined, done: true });
    expect(calls).toHaveLength(3);
  });

  it('defaults batch to 200', async () => {
    const items = Array.from({ length: 3 }, (_, i) => ({ id: String(i) }));
    const { fetch, calls } = mockFetch(listResponse(items, 1, 200));
    const pb = new Coronet('https://example.com', { fetch });
    const collected: any[] = [];
    for await (const record of pb.collection('posts').iterate()) {
      collected.push(record);
    }
    expect(collected).toEqual(items);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).searchParams.get('perPage')).toBe('200');
    expect(new URL(calls[0].url).searchParams.get('skipTotal')).toBeTruthy();
  });

  it('handles an empty first page', async () => {
    const { fetch, calls } = mockFetch(listResponse([], 1, 200));
    const pb = new Coronet('https://example.com', { fetch });
    const collected: any[] = [];
    for await (const record of pb.collection('posts').iterate({ batch: 50 })) {
      collected.push(record);
    }
    expect(collected).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it('fetches one extra empty page when the total is an exact multiple of batch', async () => {
    const pages = [
      listResponse([{ id: '1' }, { id: '2' }], 1, 2),
      listResponse([], 2, 2),
    ];
    let index = 0;
    const { fetch, calls } = mockFetch(() => pages[index++]);
    const pb = new Coronet('https://example.com', { fetch });
    const collected: any[] = [];
    for await (const record of pb.collection('posts').iterate({ batch: 2 })) {
      collected.push(record);
    }
    expect(collected).toEqual([{ id: '1' }, { id: '2' }]);
    expect(calls).toHaveLength(2);
  });
});

describe('SQL console', () => {
  it('posts the query to /api/sql and types the response', async () => {
    const payload = {
      execTime: 1,
      affectedRows: 0,
      columns: [{ name: '1', type: '', nullable: true }],
      rows: [['1']],
    };
    const { fetch, calls } = mockFetch(jsonResponse(payload));
    const pb = new Coronet('https://example.com', { fetch });
    const result = await pb.sql.query('SELECT 1', { fields: 'rows' });
    expect(result).toEqual(payload);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe('https://example.com/api/sql?fields=rows');
    expect(calls[0].body).toEqual({ query: 'SELECT 1' });
    expect(result.rows[0][0]).toBe('1');
  });

  it('forwards options like headers and query', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({}));
    const pb = new Coronet('https://example.com', { fetch });
    await pb.sql.query('SELECT 1', {
      headers: { 'X-Test': '1' },
      query: { fields: 'execTime' },
    });
    expect(calls[0].url).toBe('https://example.com/api/sql?fields=execTime');
    expect((calls[0].init.headers as any)['X-Test']).toBe('1');
  });
});

describe('OpenAPI', () => {
  it('fetches GET /api/openapi.json', async () => {
    const doc = { openapi: '3.0.0', paths: {} };
    const { fetch, calls } = mockFetch(jsonResponse(doc));
    const pb = new Coronet('https://example.com', { fetch });
    expect(await pb.openapi()).toEqual(doc);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe('https://example.com/api/openapi.json');
  });

  it('forwards options', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({}));
    const pb = new Coronet('https://example.com', { fetch });
    await pb.openapi({ headers: { 'X-Test': '1' } });
    expect((calls[0].init.headers as any)['X-Test']).toBe('1');
  });
});

describe('files.download()', () => {
  const record = {
    id: 'rec1',
    collectionId: 'pbc_posts',
    collectionName: 'posts',
  };

  it('is a CoronetFileService and keeps inherited FileService methods', async () => {
    const { fetch, calls } = mockFetch(jsonResponse({ token: 'file-token' }));
    const pb = new Coronet('https://example.com', { fetch });
    expect(pb.files).toBeInstanceOf(CoronetFileService);
    expect(
      pb.files.getURL(record, 'photo.png', { thumb: '100x100', download: true }),
    ).toBe(
      'https://example.com/api/files/pbc_posts/rec1/photo.png?thumb=100x100&download=true',
    );
    expect(await pb.files.getToken()).toBe('file-token');
    expect(calls[0].url).toBe('https://example.com/api/files/token');
  });

  it('downloads as Blob with token, thumb and Range header', async () => {
    const { fetch, calls } = mockFetch(
      new Response(new Blob(['hello range']), { status: 200 }),
    );
    const pb = new Coronet('https://example.com', { fetch });
    const blob = await pb.files.download(record, 'photo.png', {
      token: 'tok 1',
      thumb: '50x50',
      range: [0, 4],
    });

    expect(blob).toBeInstanceOf(Blob);
    expect(await blob.text()).toBe('hello range');
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    const url = new URL(calls[0].url);
    expect(url.pathname).toBe('/api/files/pbc_posts/rec1/photo.png');
    expect(url.searchParams.get('token')).toBe('tok 1');
    expect(url.searchParams.get('thumb')).toBe('50x50');
    expect((calls[0].init.headers as any).Range).toBe('bytes=0-4');
  });

  it('supports open-ended Range and no Range header when omitted', async () => {
    const { fetch, calls } = mockFetch(
      new Response(new Blob(['x']), { status: 200 }),
    );
    const pb = new Coronet('https://example.com', { fetch });
    await pb.files.download(record, 'a.txt', { range: [10] });
    expect((calls[0].init.headers as any).Range).toBe('bytes=10-');

    await pb.files.download(record, 'a.txt');
    expect((calls[1].init.headers as any).Range).toBeUndefined();
  });

  it('throws ClientResponseError on non-ok responses', async () => {
    const { fetch } = mockFetch(
      jsonResponse({ status: 404, message: 'File not found', data: {} }, 404),
    );
    const pb = new Coronet('https://example.com', { fetch });
    const err = await pb.files
      .download(record, 'missing.png')
      .catch((e) => e);
    expect(err).toBeInstanceOf(ClientResponseError);
    expect(err.status).toBe(404);
    expect(err.message).toBe('File not found');
  });

  it('applies the client timeout to downloads', async () => {
    const timeoutFetch = vi.fn((_url: any, init: any) => {
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
    const pb = new Coronet('https://example.com', {
      timeout: 10,
      fetch: timeoutFetch as any,
    });
    const err = await pb.files
      .download(record, 'a.txt')
      .catch((e) => e);
    expect(err).toBeInstanceOf(ClientResponseError);
    expect(err.isAbort).toBe(true);
  });
});
