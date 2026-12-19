import Coronet from '@nimcoronet/sdk';

const params = new URLSearchParams(window.location.search);
const baseUrl = params.get('url') || window.CORONET_URL || 'http://127.0.0.1:8090';
const pb = new Coronet(baseUrl);

const connectionEl = document.getElementById('connection');
const realtimeStatusEl = document.getElementById('realtime-status');
const errorEl = document.getElementById('error');
const authPanel = document.getElementById('auth-panel');
const appPanel = document.getElementById('app');
const guestBtn = document.getElementById('guest-btn');
const loginForm = document.getElementById('login-form');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const whoEl = document.getElementById('who');
const signoutBtn = document.getElementById('signout');
const todoForm = document.getElementById('todo-form');
const todoInput = document.getElementById('todo-input');
const todoList = document.getElementById('todos');

let liveQuery = null;
let connectCount = 0;

function showError(err) {
  console.error(err);
  errorEl.textContent = err?.message || String(err);
}

function clearError() {
  errorEl.textContent = '';
}

function renderTodos(items) {
  todoList.innerHTML = '';
  for (const item of items) {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(item.done);
    checkbox.addEventListener('change', async () => {
      clearError();
      try {
        await pb.collection('todos').update(item.id, { done: checkbox.checked });
      } catch (err) {
        checkbox.checked = !checkbox.checked;
        showError(err);
      }
    });
    const text = document.createElement('span');
    text.textContent = item.text;
    if (item.done) text.className = 'done';
    label.append(checkbox, ' ', text);

    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Delete';
    del.addEventListener('click', async () => {
      clearError();
      try {
        await pb.collection('todos').delete(item.id);
      } catch (err) {
        showError(err);
      }
    });

    li.append(label, del);
    todoList.append(li);
  }
}

async function stopLive() {
  if (liveQuery) {
    const current = liveQuery;
    liveQuery = null;
    await current.unsubscribe();
  }
}

async function startLive() {
  await stopLive();
  liveQuery = await pb.collection('todos').live({ sort: 'created' }, (items) => {
    renderTodos(items);
  });
  renderTodos(liveQuery.items);
}

async function applyAuth() {
  clearError();
  const record = pb.authStore.record;
  if (!record) {
    await stopLive();
    authPanel.hidden = false;
    appPanel.hidden = true;
    whoEl.textContent = '';
    return;
  }
  authPanel.hidden = true;
  appPanel.hidden = false;
  whoEl.textContent = pb.isAnonymous ? 'guest' : record.email || record.id;
  try {
    await startLive();
  } catch (err) {
    showError(err);
  }
}

// Track realtime connection and reconnects (the base SDK emits PB_CONNECT on
// every connect/reconnect).
pb.realtime.subscribe('PB_CONNECT', () => {
  connectCount += 1;
  if (connectCount === 1) {
    connectionEl.textContent = 'Realtime connected.';
  } else {
    connectionEl.textContent = 'Realtime connected.';
    realtimeStatusEl.textContent = 'Realtime connection re-established; todos refreshed.';
  }
}).catch(showError);

pb.realtime.onDisconnect = (activeSubscriptions) => {
  if (activeSubscriptions.length > 0) {
    connectionEl.textContent = 'Realtime connection lost, reconnecting...';
  }
};

guestBtn.addEventListener('click', async () => {
  clearError();
  try {
    await pb.collection('users').authAnonymously();
    await applyAuth();
  } catch (err) {
    showError(err);
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();
  try {
    await pb.collection('users').authWithPassword(emailInput.value, passwordInput.value);
    passwordInput.value = '';
    await applyAuth();
  } catch (err) {
    showError(err);
  }
});

signoutBtn.addEventListener('click', async () => {
  await stopLive();
  pb.authStore.clear();
  await applyAuth();
});

todoForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError();
  const text = todoInput.value.trim();
  if (!text || !pb.authStore.record) return;
  try {
    await pb.collection('todos').create({
      text,
      done: false,
      user: pb.authStore.record.id,
    });
    todoInput.value = '';
  } catch (err) {
    showError(err);
  }
});

await applyAuth();
