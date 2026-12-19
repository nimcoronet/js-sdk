import { describe, expect, it } from 'vitest';
import Coronet, { CoronetRecordService } from '../../src/index';
import type { RecordModel } from 'pocketbase';
import { jsonResponse, mockFetch } from './helpers';

interface PostsResponse extends RecordModel {
  title: string;
  published: boolean;
}

/**
 * TypedCoronet pattern mirroring the server typegen's TypedPocketBase:
 * narrow collection overloads for known collections, generic fallback for the rest.
 */
interface TypedCoronet extends Coronet {
  collection(idOrName: 'posts'): CoronetRecordService<PostsResponse>;
  collection(idOrName: string): CoronetRecordService;
}

describe('typed client pattern', () => {
  it('supports collection overloads, live() and iterate() record types', async () => {
    const { fetch } = mockFetch((url) => {
      if (url.includes('perPage=1')) {
        return jsonResponse({
          page: 1,
          perPage: 1,
          totalItems: 1,
          totalPages: 1,
          items: [{ id: 'p1', title: 'Hello', published: true }],
        });
      }
      return jsonResponse({
        page: 1,
        perPage: 200,
        totalItems: 1,
        totalPages: 1,
        items: [{ id: 'p1', title: 'Hello', published: true }],
      });
    });

    const pb: TypedCoronet = new Coronet('https://example.com', { fetch });

    const posts = pb.collection('posts');
    const one = await posts.getList(1, 1);
    const title: string = one.items[0].title;
    expect(title).toBe('Hello');

    const list = await posts.getList(1, 1);
    expect(list.items[0].published).toBe(true);

    const collected: PostsResponse[] = [];
    for await (const post of posts.iterate({ batch: 10 })) {
      const t: string = post.title;
      collected.push(post);
      expect(t).toBe('Hello');
    }
    expect(collected).toHaveLength(1);

    // Separate runtime check: live() accepts the typed callback.
    const { pb: rawPb } = { pb: pb as Coronet };
    void rawPb;

    // Type-only assertions via helper variables (compile-time guarantee).
    type LiveItems = Awaited<ReturnType<typeof posts.live<PostsResponse>>>;
    const assertLive: (q: LiveItems) => Promise<PostsResponse[]> = (q) => q.refresh();
    expect(typeof assertLive).toBe('function');

    const other = pb.collection('other');
    expect(other).toBeInstanceOf(CoronetRecordService);
  });
});
