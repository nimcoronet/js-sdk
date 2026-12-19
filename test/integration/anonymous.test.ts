import { describe, expect, it } from 'vitest';
import Coronet, { ClientResponseError } from '../../src/index';
import {
  integrationTargets,
  loginAdmin,
  uniqueName,
} from './helpers';

if (integrationTargets.length === 0) {
  describe.skip('anonymous auth (integration)', () => {
    it('skipped because neither CORONET_URL nor POCKETBASE_URL is set', () => {});
  });
} else {
  describe.each(integrationTargets)('anonymous auth ($name)', (target) => {
    it.skipIf(!target.isCoronet)(
      'authenticates anonymously and upgrades to email/password',
      async () => {
        const admin = await loginAdmin(target.url);
        const suffix = uniqueName('it_anon');
        const email = `${suffix}@example.com`;
        const password = 'sdk-anon-pass-123';
        const targetCollection = 'users';
        let userId: string | undefined;

        try {
          const guest = new Coronet(target.url);
          const service = guest.collection(targetCollection);

          const anon = await service.authAnonymously();
          userId = anon.record.id;
          expect(anon.token).toBeTruthy();
          expect(anon.record.id).toBeTruthy();
          expect(anon.record.email ?? '').toBe('');
          expect((anon.record as any).anonymous).toBe(true);
          expect(guest.isAnonymous).toBe(true);
          expect(guest.authStore.token).toBe(anon.token);
          expect(guest.authStore.record?.id).toBe(anon.record.id);

          const own = await service.getOne(anon.record.id);
          expect(own.id).toBe(anon.record.id);
          expect((own as any).anonymous).toBe(true);

          const oldToken = anon.token;
          const upgraded = await service.upgradeAnonymous({
            email,
            password,
            passwordConfirm: password,
          });
          expect(upgraded.token).toBeTruthy();
          expect(upgraded.token).not.toBe(oldToken);
          expect(upgraded.record.id).toBe(anon.record.id);
          expect((upgraded.record as any).anonymous).toBe(false);
          expect(upgraded.record.email).toBe(email);
          expect(guest.isAnonymous).toBe(false);
          expect(guest.authStore.token).toBe(upgraded.token);
          expect(guest.authStore.record?.id).toBe(anon.record.id);

          // The old anonymous token is rejected after the upgrade.
          const oldClient = new Coronet(target.url);
          await expect(
            oldClient.send(
              `/api/collections/${targetCollection}/records/${anon.record.id}`,
              { headers: { Authorization: oldToken } },
            ),
          ).rejects.toSatisfy((err: any) => {
            return err instanceof ClientResponseError && err.status === 401;
          });

          // The upgraded account can sign in with email/password.
          const signedIn = new Coronet(target.url);
          const auth = await signedIn
            .collection(targetCollection)
            .authWithPassword(email, password);
          expect(auth.record.id).toBe(anon.record.id);
          expect((auth.record as any).anonymous).toBe(false);
          expect(signedIn.isAnonymous).toBe(false);
        } finally {
          if (userId) {
            try {
              await admin.collection(targetCollection).delete(userId);
            } catch {
              // best-effort cleanup
            }
          }
        }
      },
    );
  });
}
