import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let renderMessages;
let showSeen;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  ({ renderMessages, showSeen } = await import('../../binder/js/chat-render.js'));
});

const now = new Date(2027, 2, 20, 10, 0);
const msg = (id, sender, body, sentAt) => ({ message_id: id, sender_id: sender, body, sent_at: sentAt.toISOString() });
const toHost = (frag) => {
  const host = document.createElement('div');
  host.appendChild(frag);
  return host;
};

test('inserts a Today separator', () => {
  const host = toHost(renderMessages([msg(1, 'a', 'hi', new Date(2027, 2, 20, 9, 5))], 'a', now));
  const sep = host.querySelector('.day-sep');
  assert.ok(sep);
  assert.equal(sep.textContent, 'Today');
});

test('adds a separator only when the day changes', () => {
  const list = [
    msg(1, 'a', 'one', new Date(2027, 2, 19, 23, 0)),
    msg(2, 'b', 'two', new Date(2027, 2, 20, 8, 0)),
    msg(3, 'a', 'three', new Date(2027, 2, 20, 9, 0)),
  ];
  const seps = [...toHost(renderMessages(list, 'a', now)).querySelectorAll('.day-sep')].map((n) => n.textContent);
  assert.deepEqual(seps, ['Yesterday', 'Today']);
});

test('uses bubble--own for meId', () => {
  const list = [msg(1, 'me', 'mine', new Date(2027, 2, 20, 9, 0)), msg(2, 'you', 'yours', new Date(2027, 2, 20, 9, 1))];
  const host = toHost(renderMessages(list, 'me', now));
  assert.equal(host.querySelectorAll('.bubble--own').length, 1);
  assert.equal(host.querySelectorAll('.bubble--theirs').length, 1);
  assert.match(host.querySelector('.bubble--own').textContent, /mine/);
  assert.match(host.querySelector('.bubble--own').textContent, /09:00/);
});

test('renders hostile body as text', () => {
  const body = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const host = toHost(renderMessages([msg(1, 'me', body, new Date(2027, 2, 20, 9, 0))], 'me', now));
  assert.equal(host.querySelector('img'), null);
  assert.equal(host.querySelector('script'), null);
  assert.ok(host.textContent.includes(body));
});

test('showSeen marks one bubble, moves it, and clears it', () => {
  const list = [msg(1, 'me', 'a', new Date(2027, 2, 20, 9, 0)), msg(2, 'me', 'b', new Date(2027, 2, 20, 9, 1))];
  const host = toHost(renderMessages(list, 'me', now));
  showSeen(host, 1);
  assert.equal(host.querySelectorAll('.bubble__seen').length, 1);
  assert.equal(host.querySelector('[data-message-id="1"] .bubble__seen').textContent, 'Seen');
  showSeen(host, 2);
  assert.equal(host.querySelectorAll('.bubble__seen').length, 1);
  assert.ok(host.querySelector('[data-message-id="2"] .bubble__seen'));
  showSeen(host, null);
  assert.equal(host.querySelectorAll('.bubble__seen').length, 0);
});
