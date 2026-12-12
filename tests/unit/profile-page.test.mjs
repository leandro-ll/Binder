import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

let page;
let likes;
let plist;
before(async () => {
  const { window, document } = parseHTML('<!doctype html><html><body></body></html>');
  globalThis.window = window;
  globalThis.document = document;
  page = await import('../../binder/js/lib/post-page.js');
  likes = await import('../../binder/js/lib/like-toggle.js');
  plist = await import('../../binder/js/lib/post-list.js');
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

function store(initial) {
  const state = { posts: new Map(initial.map((x) => [x.post_id, x])), changes: [], errors: [], busy: [] };
  state.opts = {
    userId: 'me',
    getPost: (id) => state.posts.get(id),
    onChange: (post) => { state.changes.push(post); state.posts.set(post.post_id, post); },
    onPending: (id, b) => state.busy.push(b),
    onError: (e) => state.errors.push(e),
  };
  return state;
}

test('toggle likes optimistically, writes once and ignores a double tap while pending', async () => {
  const f = fakeClient({ delay: true });
  const s = store([p(1, { like_count: 2 })]);
  const toggle = likes.createLikeToggle({ client: f.client, ...s.opts });
  const first = toggle(1);
  const second = toggle(1);
  f.release();
  await Promise.all([first, second]);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0], ['insert', 'post_likes', { post_id: 1, user_id: 'me' }]);
  assert.equal(s.changes[0].liked_by_me, true);
  assert.equal(s.changes[0].like_count, 3);
  assert.deepEqual(s.busy, [true, false]);
});

test('toggle on a liked post deletes the like', async () => {
  const f = fakeClient();
  const s = store([p(1, { liked_by_me: true, like_count: 1 })]);
  await likes.createLikeToggle({ client: f.client, ...s.opts })(1);
  assert.deepEqual(f.calls[0], ['delete', 'post_likes', { post_id: 1, user_id: 'me' }]);
});

test('failure reverts like state and reports the error', async () => {
  const err = { code: '500' };
  const f = fakeClient({ error: err });
  const s = store([p(1, { like_count: 2 })]);
  await likes.createLikeToggle({ client: f.client, ...s.opts })(1);
  assert.equal(s.changes.length, 2);
  assert.deepEqual(s.posts.get(1), p(1, { like_count: 2 }));
  assert.deepEqual(s.errors, [err]);
});

test('revert after a concurrent edit keeps the new body and only restores liked/count', async () => {
  const f = fakeClient({ error: { code: '500' }, delay: true });
  const s = store([p(1, { like_count: 2 })]);
  const pendingToggle = likes.createLikeToggle({ client: f.client, ...s.opts })(1);
  s.posts.set(1, { ...s.posts.get(1), body: 'edited', edited: true });
  f.release();
  await pendingToggle;
  const now = s.posts.get(1);
  assert.equal(now.body, 'edited');
  assert.equal(now.edited, true);
  assert.equal(now.liked_by_me, false);
  assert.equal(now.like_count, 2);
});

test('revert is skipped when the post was removed meanwhile', async () => {
  const f = fakeClient({ error: { code: '500' }, delay: true });
  const s = store([p(1)]);
  const t = likes.createLikeToggle({ client: f.client, ...s.opts })(1);
  s.posts.delete(1);
  f.release();
  await t;
  assert.equal(s.changes.length, 1);
  assert.equal(s.errors.length, 1);
});

test('duplicate-like error 23505 counts as success', async () => {
  const f = fakeClient({ error: { code: '23505' } });
  const s = store([p(1)]);
  await likes.createLikeToggle({ client: f.client, ...s.opts })(1);
  assert.equal(s.changes.length, 1);
  assert.equal(s.errors.length, 0);
});

test('after finishing, the same post can be toggled again', async () => {
  const f = fakeClient();
  const s = store([p(1)]);
  const toggle = likes.createLikeToggle({ client: f.client, ...s.opts });
  await toggle(1);
  await toggle(1);
  assert.equal(f.calls.length, 2);
});

function makeList() {
  const list = document.createElement('div');
  document.body.replaceChildren(list);
  const empties = [];
  const build = (post) => {
    const a = document.createElement('article');
    a.dataset.postId = String(post.post_id);
    a.setAttribute('data-post-id', String(post.post_id));
    a.textContent = post.body;
    return a;
  };
  return { list, empties, pl: plist.createPostList({ list, build, onEmptyChange: (e) => empties.push(e) }) };
}

test('post list replace swaps the node and state with the new body', () => {
  const { list, pl } = makeList();
  pl.add([p(2), p(1)]);
  pl.replace(p(1, { body: 'edited' }));
  assert.equal(list.querySelector('[data-post-id="1"]').textContent, 'edited');
  assert.equal(pl.get(1).body, 'edited');
  assert.equal(list.children.length, 2);
});

test('post list remove drops the node and reports empty only when truly empty', () => {
  const { list, empties, pl } = makeList();
  pl.add([p(2), p(1)]);
  pl.remove(2);
  assert.equal(list.querySelector('[data-post-id="2"]'), null);
  assert.equal(empties.at(-1), false);
  pl.remove(1);
  assert.equal(list.children.length, 0);
  assert.equal(empties.at(-1), true);
});

test('post list add prepends new posts and dedupes older pages', () => {
  const { list, pl } = makeList();
  pl.add([p(5), p(4)]);
  pl.add([p(6)], true);
  pl.add([p(4), p(3)]);
  assert.deepEqual([...list.children].map((n) => n.getAttribute('data-post-id')), ['6', '5', '4', '3']);
});
