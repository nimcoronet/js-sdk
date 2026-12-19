import './eventsource';
import { describe, expect, it } from 'vitest';
import Coronet, { ClientResponseError } from '../../src/index';
import {
  deleteCollection,
  integrationTargets,
  loginAdmin,
  uniqueName,
  withTimeout,
} from './helpers';

if (integrationTargets.length === 0) {
  describe.skip('integration', () => {
    it('skipped because neither CORONET_URL nor POCKETBASE_URL is set', () => {});
  });
} else {
  describe.each(integrationTargets)('integration ($name)', (target) => {
    it('health check succeeds', async () => {
      const pb = new Coronet(target.url);
      const health = await pb.health.check();
      expect(health.code).toBe(200);
      expect(typeof health.message).toBe('string');
      expect(health.message.length).toBeGreaterThan(0);
    });

    it('CRUD, filter and expand work', async () => {
      const admin = await loginAdmin(target.url);
      const authorsName = uniqueName('it_authors');
      const postsName = uniqueName('it_posts');

      try {
        const authorsCol = await admin.collections.create({
          name: authorsName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [{ name: 'name', type: 'text', required: true }],
        });

        await admin.collections.create({
          name: postsName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [
            { name: 'title', type: 'text', required: true },
            { name: 'published', type: 'bool' },
            {
              name: 'author',
              type: 'relation',
              collectionId: authorsCol.id,
              maxSelect: 1,
              required: true,
            },
          ],
        });

        const pb = new Coronet(target.url);
        const authors = pb.collection(authorsName);
        const posts = pb.collection(postsName);

        const ada = await authors.create({ name: 'Ada' });
        const linus = await authors.create({ name: 'Linus' });
        const alpha = await posts.create({
          title: 'Alpha',
          published: true,
          author: ada.id,
        });
        await posts.create({
          title: 'Beta',
          published: false,
          author: linus.id,
        });
        await posts.create({
          title: 'Gamma',
          published: true,
          author: ada.id,
        });

        expect(alpha.id).toBeTruthy();
        expect(alpha.title).toBe('Alpha');

        const list = await posts.getList(1, 10, {
          filter: 'published = true',
          sort: '-title',
          expand: 'author',
        });
        expect(list.totalItems).toBe(2);
        expect(list.items.map((r: any) => r.title)).toEqual(['Gamma', 'Alpha']);
        expect(list.items[0].expand?.author?.name).toBe('Ada');

        const one = await posts.getOne(alpha.id, { expand: 'author' });
        expect(one.title).toBe('Alpha');
        expect((one as any).expand?.author?.name).toBe('Ada');

        const updated = await posts.update(alpha.id, {
          title: 'Alpha updated',
        });
        expect(updated.title).toBe('Alpha updated');
        expect((await posts.getOne(alpha.id)).title).toBe('Alpha updated');

        expect(await posts.delete(alpha.id)).toBe(true);
        await expect(posts.getOne(alpha.id)).rejects.toBeInstanceOf(
          ClientResponseError,
        );
        expect((await posts.getList(1, 50)).totalItems).toBe(2);
      } finally {
        await deleteCollection(admin, postsName);
        await deleteCollection(admin, authorsName);
      }
    });

    it('auth with password saves the auth store', async () => {
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_auth');
      const email = `${collectionName}@example.com`;
      const password = 'sdk-integration-pass-123';

      try {
        await admin.collections.create({
          name: collectionName,
          type: 'auth',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [{ name: 'name', type: 'text' }],
        });

        const created = await admin.collection(collectionName).create({
          email,
          password,
          passwordConfirm: password,
          name: 'SDK User',
        });
        expect(created.email).toBe(email);

        const user = new Coronet(target.url);
        const auth = await user
          .collection(collectionName)
          .authWithPassword(email, password);
        expect(auth.token).toBeTruthy();
        expect(auth.record.id).toBe(created.id);
        expect(auth.record.email).toBe(email);
        expect(user.authStore.token).toBe(auth.token);
        expect(user.authStore.record?.id).toBe(created.id);
        expect(user.authStore.isValid).toBe(true);

        const anonymous = new Coronet(target.url);
        await expect(
          anonymous
            .collection(collectionName)
            .authWithPassword(email, 'wrong-password'),
        ).rejects.toSatisfy((err: any) => {
          return err instanceof ClientResponseError && err.status === 400;
        });
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });

    it('realtime emits a create event', async () => {
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_realtime');

      try {
        await admin.collections.create({
          name: collectionName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [{ name: 'title', type: 'text', required: true }],
        });

        const pb = new Coronet(target.url);
        let resolveEvent!: (event: any) => void;
        const eventPromise = new Promise<any>((resolve) => {
          resolveEvent = resolve;
        });

        const unsubscribe = await pb.collection(collectionName).subscribe(
          '*',
          (event: any) => {
            if (event?.action === 'create' && event.record?.title === 'hello realtime') {
              resolveEvent(event);
            }
          },
        );

        try {
          const created = await admin
            .collection(collectionName)
            .create({ title: 'hello realtime' });
          const event = await withTimeout(
            eventPromise,
            15000,
            'timed out waiting for realtime create event',
          );
          expect(event.action).toBe('create');
          expect(event.record.id).toBe(created.id);
          expect(event.record.title).toBe('hello realtime');
        } finally {
          await unsubscribe();
        }
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });

    it('live query sees a create', async () => {
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_live');

      try {
        await admin.collections.create({
          name: collectionName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [{ name: 'title', type: 'text', required: true }],
        });

        const pb = new Coronet(target.url);
        let resolveSeen!: (items: any[]) => void;
        const seenPromise = new Promise<any[]>((resolve) => {
          resolveSeen = resolve;
        });

        const live = await pb
          .collection(collectionName)
          .live({ sort: 'title', debounce: 20 }, (items, change) => {
            if (items.some((item: any) => item.title === 'live item')) {
              resolveSeen(items);
            }
            void change;
          });

        try {
          expect(live.items).toEqual([]);
          await admin
            .collection(collectionName)
            .create({ title: 'live item' });

          const items = await withTimeout(
            seenPromise,
            15000,
            'timed out waiting for live query create',
          );
          expect(items.map((item: any) => item.title)).toContain('live item');
          expect(live.items.map((item: any) => item.title)).toContain(
            'live item',
          );

          const refreshed = await live.refresh();
          expect(refreshed.map((item: any) => item.title)).toContain(
            'live item',
          );
        } finally {
          await live.unsubscribe();
        }
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });

    it('a subscription made while the first one is connecting still receives events', async () => {
      // Regression: the base SDK drops topics subscribed while the initial
      // subscriptions POST is in flight; Coronet resubmits them.
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_race');
      try {
        await admin.collections.create({
          name: collectionName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          fields: [{ name: 'title', type: 'text', required: true }],
        });
        const pb = new Coronet(target.url);
        // not awaited: starts connecting
        const first = pb.realtime.subscribe('PB_CONNECT', () => {});
        let resolveSeen!: () => void;
        const seen = new Promise<void>((resolve) => { resolveSeen = resolve; });
        const live = await pb
          .collection(collectionName)
          .live({ debounce: 10 }, (items) => {
            if (items.length > 0) resolveSeen();
          });
        try {
          await first;
          await admin.collection(collectionName).create({ title: 'race' });
          await withTimeout(seen, 15000, 'timed out: live query missed the event');
        } finally {
          await live.unsubscribe();
          pb.realtime.unsubscribe();
        }
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });

    it('iterate walks more records than the batch size', async () => {
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_iterate');

      try {
        await admin.collections.create({
          name: collectionName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [
            { name: 'title', type: 'text', required: true },
            { name: 'n', type: 'number' },
          ],
        });

        const pb = new Coronet(target.url);
        for (let i = 1; i <= 7; i++) {
          await pb
            .collection(collectionName)
            .create({ title: `item-${i}`, n: i });
        }

        const seen: any[] = [];
        for await (const record of pb
          .collection(collectionName)
          .iterate({ batch: 3, sort: 'n' } as any)) {
          seen.push(record);
        }

        expect(seen).toHaveLength(7);
        expect(seen.map((r) => r.n)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });

    it('uploads a file and downloads it with a Range header', async () => {
      const admin = await loginAdmin(target.url);
      const collectionName = uniqueName('it_files');
      const contents = 'hello range world';

      try {
        await admin.collections.create({
          name: collectionName,
          type: 'base',
          listRule: '',
          viewRule: '',
          createRule: '',
          updateRule: '',
          deleteRule: '',
          fields: [
            { name: 'title', type: 'text' },
            {
              name: 'doc',
              type: 'file',
              maxSelect: 1,
              maxSize: 100000,
            },
          ],
        });

        const pb = new Coronet(target.url);
        const record: any = await pb.collection(collectionName).create({
          title: 'file record',
          doc: new File([contents], 'hello.txt', { type: 'text/plain' }),
        });
        expect(typeof record.doc).toBe('string');
        expect(record.doc.length).toBeGreaterThan(0);

        const full = await pb.files.download(record, record.doc);
        expect(await full.text()).toBe(contents);

        const partial = await pb.files.download(record, record.doc, {
          range: [0, 4],
        });
        expect(partial.size).toBe(5);
        expect(await partial.text()).toBe('hello');
      } finally {
        await deleteCollection(admin, collectionName);
      }
    });
  });
}
