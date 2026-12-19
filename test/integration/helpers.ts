import Coronet from '../../src/index';

export interface IntegrationTarget {
  name: string;
  url: string;
  isCoronet: boolean;
}

export const integrationTargets: IntegrationTarget[] = [];
if (process.env.CORONET_URL) {
  integrationTargets.push({
    name: 'Coronet',
    url: process.env.CORONET_URL,
    isCoronet: true,
  });
}
if (process.env.POCKETBASE_URL) {
  integrationTargets.push({
    name: 'PocketBase',
    url: process.env.POCKETBASE_URL,
    isCoronet: false,
  });
}

export const adminEmail =
  process.env.CORONET_ADMIN_EMAIL || 'admin@example.com';
export const adminPassword =
  process.env.CORONET_ADMIN_PASSWORD || '1234567890';

let counter = 0;

/** Returns a unique, valid collection name for a test run. */
export function uniqueName(prefix: string): string {
  counter += 1;
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${stamp}_${counter}_${rand}`;
}

/** Logs in as a superuser and returns the admin client. */
export async function loginAdmin(url: string): Promise<Coronet> {
  const admin = new Coronet(url);
  await admin
    .collection('_superusers')
    .authWithPassword(adminEmail, adminPassword);
  return admin;
}

/** Best-effort collection deletion. */
export async function deleteCollection(
  admin: Coronet,
  name: string,
): Promise<void> {
  try {
    await admin.collections.delete(name);
  } catch {
    // best-effort cleanup
  }
}

/** Rejects after `ms` if the given promise has not settled. */
export function withTimeout<T>(
  promise: Promise<T>,
  ms = 15000,
  message = 'timed out',
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
