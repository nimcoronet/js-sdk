// Smoke example: CORONET_URL=http://127.0.0.1:8090 node examples/node-quickstart.mjs
import './node-eventsource.mjs';
import Coronet from '../dist/index.mjs';

const url = process.env.CORONET_URL ?? 'http://127.0.0.1:8090';
const email = process.env.CORONET_ADMIN_EMAIL ?? 'admin@example.com';
const password = process.env.CORONET_ADMIN_PASSWORD ?? '1234567890';
const collection = process.env.CORONET_COLLECTION ?? '_superusers';

const pb = new Coronet(url);

const health = await pb.health.check();
console.log(`health: ${health.code} ${health.message}`);

await pb.collection('_superusers').authWithPassword(email, password);
console.log(
  `auth: ${pb.authStore.record?.email} (superuser: ${pb.authStore.isSuperuser})`,
);

let count = 0;
for await (const record of pb.collection(collection).iterate({ batch: 10, sort: '-created' })) {
  console.log(`iterate: ${record.id}`);
  count++;
}
console.log(`iterate done: ${count} record(s)`);

const live = await pb.collection(collection).live({ sort: '-created' }, (items, change) => {
  console.log(`live: ${items.length} item(s)${change ? ` (${change.action})` : ''}`);
});
console.log('live query open for 3 seconds ...');
await new Promise((resolve) => setTimeout(resolve, 3000));
await live.unsubscribe();
console.log('done');
