import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let setTabDot;
let startUnreadBadge;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  globalThis.CustomEvent = window.CustomEvent;
  ({ setTabDot, startUnreadBadge } = await import('../../binder/js/unread-badge.js'));
});

const makeTab = () => {
  const { document } = parseHTML('<a class="tab" href="chats.html"><span>Chats</span></a>');
  return document.querySelector('a');
};

test('adds one unread dot and an aria-label when on', () => {
  const tab = makeTab();
  setTabDot(tab, true);
  assert.equal(tab.querySelectorAll('.unread-dot').length, 1);
  assert.equal(tab.getAttribute('aria-label'), 'Chats, unread messages');
});

test('is idempotent when turned on twice', () => {
  const tab = makeTab();
  setTabDot(tab, true);
  setTabDot(tab, true);
  assert.equal(tab.querySelectorAll('.unread-dot').length, 1);
});

test('removes the dot and the label when off', () => {
  const tab = makeTab();
  setTabDot(tab, true);
  setTabDot(tab, false);
  assert.equal(tab.querySelectorAll('.unread-dot').length, 0);
  assert.equal(tab.hasAttribute('aria-label'), false);
});

test('does not throw for a missing tab', () => {
  assert.doesNotThrow(() => setTabDot(null, true));
  assert.doesNotThrow(() => setTabDot(null, false));
});

test('startUnreadBadge does nothing when the page has no Chats tab', async () => {
  let touched = false;
  const client = new Proxy({}, { get: () => { touched = true; throw new Error('should not be used'); } });
  await startUnreadBadge(client, { pollMs: 0 });
  assert.equal(touched, false);
});

function fakeClient(results) {
  const calls = { hasUnread: 0 };
  const client = {
    calls,
    auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } }, error: null }) },
    matches: {
      hasUnread: async () => { calls.hasUnread += 1; return results.shift() ?? success(false); },
    },
  };
  return client;
}

const failure = { data: null, error: { message: 'boom' } };
const success = (data) => ({ data, error: null });
const toastCount = () => document.querySelectorAll('.toast').length;

function withChatsTab() {
  document.body.innerHTML = '<nav class="tabbar"><a class="tab" href="chats.html"><span>Chats</span></a></nav>';
  return document.querySelector('.tabbar a');
}

test('toasts once per failure streak and again after a success', async () => {
  withChatsTab();
  document.getElementById('toast-host')?.remove();
  const client = fakeClient([failure, failure, success(false), failure]);
  await startUnreadBadge(client, { pollMs: 0 });
  assert.equal(toastCount(), 1);
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  document.dispatchEvent(new window.Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(toastCount(), 1, 'second consecutive failure stays silent');
  document.dispatchEvent(new window.Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 0));
  document.dispatchEvent(new window.Event('visibilitychange'));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(toastCount(), 2, 'failure after a success toasts again');
});

test('pageshow with persisted re-checks unread state', async () => {
  const tab = withChatsTab();
  const client = fakeClient([success(false), success(true)]);
  await startUnreadBadge(client, { pollMs: 0 });
  window.dispatchEvent(new window.Event('pagehide'));
  window.dispatchEvent(Object.assign(new window.Event('pageshow'), { persisted: true }));
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(client.calls.hasUnread, 2);
  assert.equal(tab.querySelectorAll('.unread-dot').length, 1);
});

test('a successful check dispatches unread-changed with the boolean', async () => {
  withChatsTab();
  const seen = [];
  const listener = (e) => seen.push(e.detail.unread);
  document.addEventListener('unread-changed', listener);
  try {
    await startUnreadBadge(fakeClient([success(true)]), { pollMs: 0 });
    assert.deepEqual(seen, [true]);
  } finally {
    document.removeEventListener('unread-changed', listener);
  }
});

test('a failed check does not dispatch unread-changed', async () => {
  withChatsTab();
  let fired = 0;
  const listener = () => { fired += 1; };
  document.addEventListener('unread-changed', listener);
  try {
    await startUnreadBadge(fakeClient([failure]), { pollMs: 0 });
    assert.equal(fired, 0);
  } finally {
    document.removeEventListener('unread-changed', listener);
  }
});
