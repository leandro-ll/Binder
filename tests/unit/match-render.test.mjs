import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let r;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  r = await import('../../binder/js/match-render.js');
});

const NOW = new Date(2027, 2, 20, 10, 0);
const at = (day, hour) => new Date(2027, 2, day, hour, 0).toISOString();
const match = (id, name, createdDay, lastMessage = null) => ({
  match_id: id, created_at: at(createdDay, 9), other: { user_id: `u${id}`, full_name: name, photo_path: null }, last_message: lastMessage,
});
const talked = match(1, 'Sinta Wulandari', 1, { body: 'See you <b>there</b>', sent_at: at(20, 9), sender_id: 'me' });
const fresh = match(2, 'Bagas Saputra', 10);
const opts = { getPublicUrl: () => null, meId: 'me', now: NOW };

test('matches view shows everyone, newest match first', () => {
  const tiles = r.renderMatchTiles([talked, fresh], opts);
  assert.deepEqual(tiles.map((t) => t.querySelector('.match-tile__name').textContent), ['Bagas Saputra', 'Sinta Wulandari']);
});

test('only people without messages are marked as new', () => {
  const [bagas, sinta] = r.renderMatchTiles([talked, fresh], opts);
  assert.equal(bagas.querySelector('.match-tile__new').textContent, 'Say hi');
  assert.equal(sinta.querySelector('.match-tile__new'), null);
});

test('tiles open the chat and remember to come back to matches', () => {
  const [tile] = r.renderMatchTiles([fresh], opts);
  assert.equal(tile.querySelector('a').getAttribute('href'), 'chat.html?match=2&from=matches');
});

test('chats view lists only conversations with their last message as text', () => {
  const rows = r.renderChatRows([talked, fresh], opts);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].querySelector('.chat-row__last').textContent, 'You: See you <b>there</b>');
  assert.equal(rows[0].querySelector('.chat-row__last b'), null);
  assert.equal(rows[0].querySelector('a').getAttribute('href'), 'chat.html?match=1');
});

test('input list is not reordered', () => {
  const list = [talked, fresh];
  r.renderMatchTiles(list, opts);
  assert.deepEqual(list, [talked, fresh]);
});

test('unread chats get a dot on the photo', () => {
  const [row] = r.renderChatRows([{ ...talked, unread: true }], opts);
  assert.equal(row.querySelectorAll('.chat-row__avatar .unread-dot').length, 1);
  assert.match(row.querySelector('a .sr-only').textContent, /unread/);
  const [read] = r.renderChatRows([{ ...talked, unread: false }], opts);
  assert.equal(read.querySelector('.unread-dot'), null);
  assert.equal(read.querySelector('.sr-only'), null);
  const [noKey] = r.renderChatRows([talked], opts);
  assert.equal(noKey.querySelector('.unread-dot'), null);
  assert.equal(noKey.querySelector('.sr-only'), null);
});
