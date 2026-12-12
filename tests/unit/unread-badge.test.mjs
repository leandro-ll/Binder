import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let setTabDot;
let startUnreadBadge;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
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
  await startUnreadBadge(client);
  assert.equal(touched, false);
});
