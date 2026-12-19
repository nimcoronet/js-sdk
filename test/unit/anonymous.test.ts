import { describe, expect, it } from 'vitest';
import Coronet, { BaseAuthStore, CoronetRecordService } from '../../src/index';
import { jsonResponse, mockFetch } from './helpers';

const anonRecord = {
  id: 'anon1',
  email: '',
  verified: false,
  anonymous: true,
  collectionId: 'pbc_users',
  collectionName: 'users',
};

describe('anonymous authentication', () => {
  it('authAnonymously posts to auth-anonymous and saves the auth in the store', async () => {
    const { fetch, calls } = mockFetch(
      jsonResponse({ token: 'anon-token', record: anonRecord }),
    );
    const pb = new Coronet('https://example.com', { fetch });

    const response = await pb.collection('users').authAnonymously({
      headers: { 'X-Custom': 'value' },
      query: { expand: 'profile' },
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(
      'https://example.com/api/collections/users/auth-anonymous?expand=profile',
    );
    expect((calls[0].init.headers as any)['X-Custom']).toBe('value');
    expect(response.token).toBe('anon-token');
    expect(response.record).toMatchObject({ id: 'anon1', anonymous: true });
    expect(pb.authStore.token).toBe('anon-token');
    expect(pb.authStore.record).toMatchObject({ id: 'anon1', anonymous: true });
    expect(pb.isAnonymous).toBe(true);
  });

  it('returns a CoronetRecordService from collection()', () => {
    const pb = new Coronet('https://example.com');
    expect(pb.collection('users')).toBeInstanceOf(CoronetRecordService);
  });

  it('upgradeAnonymous posts credentials plus extra fields and saves the new auth', async () => {
    const store = new BaseAuthStore();
    store.save('anon-token', anonRecord as any);
    const upgraded = {
      ...anonRecord,
      email: 'me@example.com',
      anonymous: false,
    };
    const { fetch, calls } = mockFetch(
      jsonResponse({ token: 'real-token', record: upgraded }),
    );
    const pb = new Coronet('https://example.com', { authStore: store, fetch });
    expect(pb.isAnonymous).toBe(true);

    const response = await pb.collection('users').upgradeAnonymous({
      email: 'me@example.com',
      password: 'secret123',
      passwordConfirm: 'secret123',
      name: 'Me',
      avatar: null,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url).toBe(
      'https://example.com/api/collections/users/upgrade-anonymous',
    );
    expect(calls[0].body).toEqual({
      email: 'me@example.com',
      password: 'secret123',
      passwordConfirm: 'secret123',
      name: 'Me',
      avatar: null,
    });
    expect((calls[0].init.headers as any).Authorization).toBe('anon-token');
    expect(response.token).toBe('real-token');
    expect(response.record.anonymous).toBe(false);
    expect(pb.authStore.token).toBe('real-token');
    expect(pb.authStore.record).toMatchObject({
      id: 'anon1',
      email: 'me@example.com',
      anonymous: false,
    });
    expect(pb.isAnonymous).toBe(false);
  });

  it('upgradeAnonymous forwards options', async () => {
    const { fetch, calls } = mockFetch(
      jsonResponse({ token: 't', record: { ...anonRecord, anonymous: false } }),
    );
    const pb = new Coronet('https://example.com', { fetch });
    await pb.collection('users').upgradeAnonymous(
      { email: 'a@b.c', password: 'p', passwordConfirm: 'p' },
      { query: { fields: 'id' }, headers: { 'X-Test': '1' } },
    );
    expect(calls[0].url).toBe(
      'https://example.com/api/collections/users/upgrade-anonymous?fields=id',
    );
    expect((calls[0].init.headers as any)['X-Test']).toBe('1');
  });

  it('regular authWithPassword still works and clears isAnonymous', async () => {
    const store = new BaseAuthStore();
    store.save('anon-token', anonRecord as any);
    const { fetch, calls } = mockFetch(
      jsonResponse({
        token: 'pw-token',
        record: { ...anonRecord, anonymous: false, email: 'x@y.z' },
      }),
    );
    const pb = new Coronet('https://example.com', { authStore: store, fetch });
    await pb.collection('users').authWithPassword('x@y.z', 'pw');
    expect(calls[0].url).toBe(
      'https://example.com/api/collections/users/auth-with-password',
    );
    expect(pb.authStore.token).toBe('pw-token');
    expect(pb.isAnonymous).toBe(false);
  });
});
