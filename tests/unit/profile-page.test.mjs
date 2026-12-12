import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let page;
let likes;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  page = await import('../../binder/js/lib/post-page.js');
  likes = await import('../../binder/js/lib/like-toggle.js');
});

const p = (id, extra = {}) => ({ post_id: id, body: `b${id}`, like_count: 0, liked_by_me: false, ...extra });

test('appendPostPage appends older posts, dedupes by post_id and keeps desc order', () => {
  const out = page.appendPostPage([p(9), p(8)], [p(8), p(7), p(6)]);
  assert.deepEqual(out.map((x) => x.post_id), [9, 8, 7, 6]);
});

test('appendPostPage keeps existing copy on duplicates and does not mutate', () => {
  const existing = [p(5, { like_count: 4 })];
  const out = page.appendPostPage(existing, [p(5, { like_count: 0 }), p(7)]);
  assert.deepEqual(out.map((x) => x.post_id), [7, 5]);
  assert.equal(out[1].like_count, 4);
  assert.equal(existing.length, 1);
});

function fakeClient({ error = null, delay = false } = {}) {
  const calls = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const table = (name) => ({
    insert: async (row) => { calls.push(['insert', name, row]); if (delay) await gate; return { error }; },
    delete: () => ({
      match: async (row) => { calls.push(['delete', name, row]); if (delay) await gate; return { error }; },
    }),
  });
  return { calls, release, client: { from: table } };
}

test('toggle likes optimistically, writes once and ignores a double tap while pending', async () => {
  const f = fakeClient({ delay: true });
  const changes = [];
  const toggle = likes.createLikeToggle({ client: f.client, userId: 'me', onChange: (post) => changes.push(post), onError: () => {} });
  const post = p(1, { like_count: 2 });
  const first = toggle(post);
  const second = toggle(post);
  f.release();
  await Promise.all([first, second]);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0], ['insert', 'post_likes', { post_id: 1, user_id: 'me' }]);
  assert.equal(changes[0].liked_by_me, true);
  assert.equal(changes[0].like_count, 3);
});

test('toggle on a liked post deletes the like', async () => {
  const f = fakeClient();
  const toggle = likes.createLikeToggle({ client: f.client, userId: 'me', onChange() {}, onError() {} });
  await toggle(p(1, { liked_by_me: true, like_count: 1 }));
  assert.deepEqual(f.calls[0], ['delete', 'post_likes', { post_id: 1, user_id: 'me' }]);
});

test('failure reverts to the original post and reports the error', async () => {
  const err = { code: '500', message: 'boom' };
  const f = fakeClient({ error: err });
  const changes = [];
  const errors = [];
  const toggle = likes.createLikeToggle({ client: f.client, userId: 'me', onChange: (x) => changes.push(x), onError: (e) => errors.push(e) });
  const post = p(1, { like_count: 2 });
  await toggle(post);
  assert.equal(changes.length, 2);
  assert.equal(changes[0].liked_by_me, true);
  assert.deepEqual(changes[1], post);
  assert.deepEqual(errors, [err]);
});

test('duplicate-like error 23505 counts as success', async () => {
  const f = fakeClient({ error: { code: '23505' } });
  const changes = [];
  const errors = [];
  const toggle = likes.createLikeToggle({ client: f.client, userId: 'me', onChange: (x) => changes.push(x), onError: (e) => errors.push(e) });
  await toggle(p(1));
  assert.equal(changes.length, 1);
  assert.equal(errors.length, 0);
});

test('after finishing, the same post can be toggled again', async () => {
  const f = fakeClient();
  const toggle = likes.createLikeToggle({ client: f.client, userId: 'me', onChange() {}, onError() {} });
  await toggle(p(1));
  await toggle(p(1, { liked_by_me: true, like_count: 1 }));
  assert.equal(f.calls.length, 2);
});
