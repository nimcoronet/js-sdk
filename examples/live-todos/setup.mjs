// Creates (or updates) the `todos` collection for examples/live-todos.
// Usage:
//   CORONET_URL=http://127.0.0.1:8090 \
//   CORONET_ADMIN_EMAIL=admin@example.com \
//   CORONET_ADMIN_PASSWORD=1234567890 \
//   node examples/live-todos/setup.mjs
import Coronet from '../../dist/index.mjs';

const url = process.env.CORONET_URL ?? 'http://127.0.0.1:8090';
const email = process.env.CORONET_ADMIN_EMAIL ?? 'admin@example.com';
const password = process.env.CORONET_ADMIN_PASSWORD ?? '1234567890';

const admin = new Coronet(url);
await admin.collection('_superusers').authWithPassword(email, password);

const rules = {
  listRule: 'user = @request.auth.id',
  viewRule: 'user = @request.auth.id',
  createRule: 'user = @request.auth.id',
  updateRule: 'user = @request.auth.id',
  deleteRule: 'user = @request.auth.id',
};

let existing = null;
try {
  existing = await admin.collections.getOne('todos');
} catch (err) {
  if (err?.status !== 404) throw err;
}

if (existing) {
  await admin.collections.update('todos', rules);
  console.log('todos collection already exists (rules ensured).');
} else {
  const users = await admin.collections.getOne('users');
  await admin.collections.create({
    name: 'todos',
    type: 'base',
    ...rules,
    fields: [
      {
        name: 'user',
        type: 'relation',
        collectionId: users.id,
        maxSelect: 1,
        required: true,
        cascadeDelete: true,
      },
      { name: 'text', type: 'text', required: true },
      { name: 'done', type: 'bool' },
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ],
  });
  console.log('Created todos collection.');
}
